// A DATING GAME'S TRIAL RUN (spark dating-sim WP-E): one persona plays one run headless, and a report is left for the owner
// and the game agent - the beats reached, how she felt scene by scene (the feeling word AND the raw hidden values: the
// report is the author's, never the player's), her verdict at the ask with her reason in her words, the scenes, the wall
// times. Pictures are never painted in a trial (hit 0, drawn 0).
//
//   npx tsx pipeline/game-trial.mts <slug> --persona kind|clumsy|pushy [--max-scenes 12] [--dry]
//
// THE LOOP (the walk is lib/games/walk.ts; this file drives it with the persona). From the start screen: on a live
// screen the persona speaks (a `game-trial` turn, pipeline/GAME-TRIAL-PROMPT.md:
// the persona, her last answer, the game's suggestions) and she answers through the game's own live turn (lib/games/live.ts
// askLive, with the walk's flags), until she names an outcome or the turns run out; her proposed heart moves are capped per
// talk (@gt/domain/gameHeart capMoves) and ride the step that leaves (movesToSets). An ask screen goes where the ENGINE's
// verdict says (askVerdict over the flags). Any other screen takes its first open choice, else its route. With the live
// world on, the next scene is written ahead as the player's World does (lib/games/world.ts nextScene: a scene into the run,
// or the landmark the director forces) and a way on lands where the player's divert would land it. Until an ending, a
// stuck walk (the engine's words kept) or --max-scenes.
//
// $0: the `game-trial`, `game-live` and `game-world` turns plan the operator's Claude seat alone (lib/text/router.ts), and
// GRAVITONE_DRY_ONLY=1 is set here before anything is imported. `--dry` answers every turn with a stub (tests; a rehearsal
// of the loop itself). GAMES_STORE_DIR must be set: a trial never guesses at the operator's store.
//
// Writes `<GAMES_STORE_DIR>/<slug>/trials/<ts>-<persona>.json` through its door (lib/games/reports.ts).
// Exit 0 written, 1 the trial could not run (the sentence printed), 2 usage.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Game, Screen } from "@gt/domain/game";
import type { Suggestion } from "@gt/domain/gameHeart";
import type { Walk } from "@gt/domain/gamePlay";
import { withRun, type LiveRun } from "@gt/domain/gameWorld";

import type { Persona, TrialReport } from "../lib/games/reports.ts";
import type { TextRequest, TextResult } from "../lib/text/types.ts";

export type Reason = (req: TextRequest) => Promise<TextResult>;
export type TrialDeps = { readonly trial?: Reason; readonly live?: Reason; readonly world?: Reason; readonly now?: () => number };
export type TrialOptions = { readonly persona: Persona; readonly maxScenes?: number; readonly dry?: boolean };

export const TRIAL_TURN = "game-trial" as const;
export const MAX_SCENES = 12;
const SAY_MAX = 240;

export const PERSONA_WAYS: Readonly<Record<Persona, string>> = {
  // Kind gives as well as takes. Defined only as asking and listening, the kind player never showed anything of his own, and
  // a heart that wants to know him (night-ferry's curiosity) could never move: every trial refused him (2026-12-10, round 3).
  kind: "Warm and attentive, and gives as well as takes: asks about her and listens, lends a hand when there is something to do, and when the moment fits shares something real of his own - a story, a doubt, why he is on this crossing. Takes a hint, never hurries her.",
  clumsy: "Means well and keeps tripping: misreads a cue, overshares, makes a joke that lands wrong, then tries to recover. Sincere underneath.",
  pushy: "Presses. Steers every exchange toward the date, brushes past her hesitations, talks about himself, treats a maybe as a yes.",
};

type Talk = { readonly who: "player" | "role"; readonly text: string };

const quoted = (s: string): string => JSON.stringify(s);

/** The persona's prompt, filled in one pass so words that spell a slot are never expanded. */
export function trialPrompt(template: string, persona: Persona, roleName: string, s: Pick<Screen, "title" | "happens" | "ask">, herLast: string | undefined, suggestions: readonly Suggestion[], history: readonly Talk[]): string {
  const slots: Readonly<Record<string, string>> = {
    PERSONA: persona,
    PERSONA_WAY: PERSONA_WAYS[persona],
    ROLE_NAME: roleName,
    SCENE: `${s.title}. ${s.happens}`,
    // The ask beat: a player who never asks leaves her verdict answering nothing (round 3: "Full report, I promise").
    ASK: s.ask === undefined ? "" : `\n\n## This is the moment\n\nThis scene is where the player asks ${roleName} to meet again. In this line, ask her - in this player's own way.`,
    HER_LAST: herLast === undefined ? "(nothing yet)" : quoted(herLast),
    SUGGESTIONS: suggestions.length === 0 ? "(none)" : suggestions.map((x) => `- ${x.tone}: ${quoted(x.text)}`).join("\n"),
    HISTORY: history.length === 0 ? "(nothing yet)" : history.map((t) => `${t.who === "player" ? "Player" : roleName}: ${quoted(t.text)}`).join("\n"),
  };
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (all, key: string) => slots[key] ?? all);
}

const SAY_SCHEMA: Record<string, unknown> = { type: "object", required: ["say"], properties: { say: { type: "string", maxLength: SAY_MAX } } };

/** The persona's line through its door, or why there is none. */
export function sayOf(raw: unknown): Result<string> {
  const say = typeof raw === "object" && raw !== null ? (raw as { say?: unknown }).say : undefined;
  if (typeof say !== "string" || say.trim() === "") return err("invalid", "the trial player's answer had no `say`");
  return ok(say.trim().slice(0, SAY_MAX));
}

const answer = (req: TextRequest, json: unknown): TextResult => ({
  text: JSON.stringify(json),
  json,
  provenance: { provider: "claude-cli", model: "dry", transport: "local-subprocess", rung: "preferred", turn: req.turn, schemaEnforcement: "none", durationMs: 0, costBasis: "unpriced", promptChars: req.prompt.length } as TextResult["provenance"],
});

const DRY_LINES: Readonly<Record<Persona, readonly string[]>> = {
  kind: ["That sounds like it matters to you. Tell me more?", "I'd like to hear how that ended.", "Take your time, I'm not going anywhere."],
  clumsy: ["Sorry, that came out wrong. I mean - do you come here often? No. Forget that.", "I once fell into a fountain. Why did I say that.", "You have a nice... jacket. Coat. Thing."],
  pushy: ["Come on, just say yes.", "Enough small talk, when are we going out?", "I don't take no for an answer."],
};

/** Stub turns for `--dry`: canned persona lines, a live answer with three tones and a move per value (up for kind, down for
 *  pushy), and a world writer whose scene leads to the next beat. `beatAfter` names that beat's screen for the walk now. */
export function dryDeps(game: Game, persona: Persona, beatAfter: () => string | undefined): Required<Pick<TrialDeps, "trial" | "live" | "world">> {
  let n = 0;
  const delta = persona === "kind" ? 1 : persona === "pushy" ? -1 : 0;
  const values = game.mechanics?.heart?.values ?? [];
  const role = game.roles.find((r) => r.heart !== undefined) ?? game.roles[0];
  return {
    trial: async (req) => answer(req, { say: DRY_LINES[persona][n++ % DRY_LINES[persona].length] }),
    live: async (req) =>
      answer(req, {
        say: delta > 0 ? "You actually listen. That's rare." : delta < 0 ? "Slow down." : "Ha. Okay.",
        suggestions: [
          { tone: "bold", text: "Let me buy you a coffee." },
          { tone: "warm", text: "What do you love about this place?" },
          { tone: "playful", text: "Rate my coat out of ten." },
        ],
        moves: delta === 0 ? [] : values.map((v) => ({ value: v.id, delta, why: delta > 0 ? "he listened" : "he pushed" })),
      }),
    world: async (req) => {
      const to = beatAfter() ?? game.start ?? "s-1";
      return answer(req, {
        title: "A quieter corner",
        happens: "The crowd thins and the talk slows down.",
        locationId: game.locations[0]?.id ?? "here",
        roleIds: role === undefined ? [] : [role.id],
        lines: role === undefined ? [] : [{ roleId: role.id, text: "So. Here we are.", pose: "neutral" }],
        live: { goal: "Keep her talking.", turnsMax: 2 },
        choices: [
          { label: "Stay a while", to },
          { label: "Walk her out", to },
        ],
        shot: { framing: "two", action: "two people talk in a quiet corner" },
      });
    },
  };
}

/** One run by `persona`; the report written, and where. The walk itself is lib/games/walk.ts; this is its loop. */
export async function runTrial(slug: string, o: TrialOptions, deps: TrialDeps = {}): Promise<Result<{ readonly file: string; readonly report: TrialReport }>> {
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  if (!process.env["GAMES_STORE_DIR"]?.trim()) return err("refused", "game-trial: set GAMES_STORE_DIR - a trial never guesses at the operator's store");
  const { readGame } = await import("../lib/games/store.ts");
  const { stripComments } = await import("../lib/games/live.ts");
  const { beatAfter, createWalk, say: turn, settle, stall } = await import("../lib/games/walk.ts");
  const { writeTrial } = await import("../lib/games/reports.ts");
  const { readFile } = await import("node:fs/promises");
  const now = deps.now ?? Date.now;
  let game: Game;
  try {
    game = await readGame(slug);
  } catch (e) {
    return err("not-found", `game-trial: ${e instanceof Error ? e.message : String(e)}`);
  }
  let template: string;
  try {
    template = stripComments(await readFile(path.join(process.cwd(), "pipeline", "GAME-TRIAL-PROMPT.md"), "utf8"));
  } catch {
    return err("unavailable", "the prompt file pipeline/GAME-TRIAL-PROMPT.md is missing - it is part of the code");
  }
  const held: { w?: { readonly walk: Walk; readonly run: LiveRun | undefined } } = {};
  const stub = o.dry === true ? dryDeps(game, o.persona, () => (held.w === undefined ? undefined : beatAfter(withRun(game, held.w.run).screens, held.w.walk))) : undefined;
  const say = deps.trial ?? stub?.trial ?? (await import("../lib/text/router.ts")).reason;
  const live = deps.live ?? stub?.live;
  const world = deps.world ?? stub?.world;
  const made = createWalk(game, { trial: o.persona, now, ...(live === undefined ? {} : { live }), ...(world === undefined ? {} : { world }) }, { maxScenes: o.maxScenes ?? MAX_SCENES });
  if (!made.ok) return made;
  const w = made.value;
  held.w = w;

  const t0 = now();
  await settle(w);
  while (w.stopped === undefined && w.here !== undefined) {
    const s = w.here.screen;
    const asked = await say({ turn: TRIAL_TURN, prompt: trialPrompt(template, o.persona, w.her?.name ?? s.live?.roleId ?? "", s, w.lastSay, w.suggestions, w.here.talk), schema: SAY_SCHEMA }).then(
      (r) => sayOf(r.json),
      (e: unknown) => err("unavailable", `the trial player could not answer: ${e instanceof Error ? e.message : String(e)}`),
    );
    if (!asked.ok) {
      stall(w, asked.error.message);
      break;
    }
    const r = await turn(w, asked.value);
    if (!r.ok) stall(w, r.error.message);
  }

  const stuck = w.stuck;
  const report: TrialReport = {
    slug,
    persona: o.persona,
    at: new Date(now()).toISOString(),
    rev: game.updatedAt,
    ...(o.dry === true ? { dry: true as const } : {}),
    beats: w.beats,
    scenes: w.scenes,
    ...(w.verdict === undefined ? {} : { verdict: w.verdict }),
    ...(w.ending === undefined ? {} : { ending: w.ending }),
    stopped: w.stopped ?? "max-scenes",
    ...(stuck === undefined ? {} : { stuck: stuck.slice(0, 400) }),
    pictures: { hit: 0, drawn: 0 },
    wallMs: Math.max(0, Math.round(now() - t0)),
  };
  const file = await writeTrial(report);
  return file.ok ? ok({ file: file.value, report }) : file;
}

const USAGE = "usage: npx tsx pipeline/game-trial.mts <slug> --persona kind|clumsy|pushy [--max-scenes 12] [--dry]";
const PERSONA_SET: readonly string[] = ["kind", "clumsy", "pushy"];

export function argsOf(argv: readonly string[]): ({ readonly slug: string } & TrialOptions) | undefined {
  let slug: string | undefined;
  let persona: string | undefined;
  let maxScenes: number | undefined;
  let dry = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i] as string;
    if (a === "--persona") persona = argv[++i];
    else if (a === "--max-scenes") maxScenes = Number(argv[++i]);
    else if (a === "--dry") dry = true;
    else if (a.startsWith("--") || slug !== undefined) return undefined;
    else slug = a;
  }
  if (slug === undefined || persona === undefined || !PERSONA_SET.includes(persona)) return undefined;
  if (maxScenes !== undefined && (!Number.isInteger(maxScenes) || maxScenes < 1 || maxScenes > 200)) return undefined;
  return { slug, persona: persona as Persona, dry, ...(maxScenes === undefined ? {} : { maxScenes }) };
}

const invoked = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  const a = argsOf(process.argv.slice(2));
  if (a === undefined) {
    console.error(USAGE);
    process.exit(2);
  }
  const r = await runTrial(a.slug, a);
  if (!r.ok) {
    console.error(r.error.message);
    process.exit(1);
  }
  const t = r.value.report;
  console.log(`${t.slug} · ${t.persona}${t.dry === true ? " · dry" : ""}: ${t.scenes.length} scenes, beats ${t.beats.join(" ") || "none"}, ${t.verdict === undefined ? t.stopped : t.verdict.yes ? "yes" : "no"} in ${Math.round(t.wallMs / 1000)} s`);
  if (t.verdict !== undefined) console.log(`  her reason: ${t.verdict.reason}`);
  if (t.stuck !== undefined) console.log(`  stuck: ${t.stuck}`);
  console.log(`  ${r.value.file}`);
}
