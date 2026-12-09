// A DATING GAME'S TRIAL RUN (spark dating-sim WP-E): one persona plays one run headless, and a report is left for the owner
// and the game agent - the beats reached, how she felt scene by scene (the feeling word AND the raw hidden values: the
// report is the author's, never the player's), her verdict at the ask with her reason in her words, the scenes, the wall
// times. Pictures are never painted in a trial (hit 0, drawn 0).
//
//   npx tsx pipeline/game-trial.mts <slug> --persona kind|clumsy|pushy [--max-scenes 12] [--dry]
//
// THE LOOP. From the start screen: on a live screen the persona speaks (a `game-trial` turn, pipeline/GAME-TRIAL-PROMPT.md:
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
import type { Assign, Game, Screen } from "@gt/domain/game";
import { askVerdict, ASK_CHOICES, capMoves, feelingOf, heartFlagsOf, movesToSets, warmthOf, type HeartMove, type Suggestion } from "@gt/domain/gameHeart";
import { choose, follow, hereOf, offered, rulesOf, startWalk, stepTo, takenOn, type FlagState, type Walk } from "@gt/domain/gamePlay";
import { landmarksOf, LIVE_SCREEN_RE, nextLandmark, withRun, type LiveRun } from "@gt/domain/gameWorld";

import type { Persona, TrialReport, TrialScene } from "../lib/games/reports.ts";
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

type Talk = { who: "player" | "role"; text: string };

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

/** The highest beat a walk has stood on, and the landmark after it. */
function beatAfter(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): string | undefined {
  const all = landmarksOf(screens);
  const on = new Set(walk.map((s) => s.screen));
  const high = all.filter((b) => on.has(b.screenId)).reduce((m, b) => Math.max(m, b.beat), 0);
  return all.find((b) => b.beat > high)?.screenId;
}

/** The step a choice takes onto a screen it does not name - the landmark the director forces - with its writes and moves. */
function onto(g: Game, walk: Walk, choiceId: string | undefined, to: string, moves: readonly Assign[]): Walk {
  const here = hereOf(walk);
  const target = g.screens.find((s) => s.id === to);
  const from = g.screens.find((s) => s.id === here?.screen);
  if (here === undefined || target === undefined) return walk;
  const c = from?.choices.find((x) => x.id === choiceId);
  const r = c === undefined ? from?.next?.[0] : undefined;
  const via = c === undefined ? { route: r?.id ?? "director" } : { choice: c.id, label: c.label, ...(moves.length === 0 ? {} : { moves }) };
  return [...walk, stepTo(target, here.flags, { sets: [...(c?.sets ?? r?.sets ?? []), ...moves], via }, rulesOf(g).bounds)];
}

/** One run by `persona`; the report written, and where. */
export async function runTrial(slug: string, o: TrialOptions, deps: TrialDeps = {}): Promise<Result<{ readonly file: string; readonly report: TrialReport }>> {
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  if (!process.env["GAMES_STORE_DIR"]?.trim()) return err("refused", "game-trial: set GAMES_STORE_DIR - a trial never guesses at the operator's store");
  const { readGame } = await import("../lib/games/store.ts");
  const { askLive, stripComments } = await import("../lib/games/live.ts");
  const { nextScene } = await import("../lib/games/world.ts");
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
  const start = startWalk(game);
  if (start === undefined) return err("invalid", `${slug} has no start screen`);
  let walk: Walk = start;
  let run: LiveRun | undefined;
  const ref = { walk };
  const stub = o.dry === true ? dryDeps(game, o.persona, () => beatAfter(withRun(game, run).screens, ref.walk)) : undefined;
  const say = deps.trial ?? stub?.trial ?? (await import("../lib/text/router.ts")).reason;
  const live = deps.live ?? stub?.live;
  const world = deps.world ?? stub?.world;
  const values = game.mechanics?.heart?.values ?? [];
  const her = game.roles.find((r) => r.heart !== undefined) ?? game.roles.find((r) => game.screens.some((s) => s.ask?.roleId === r.id));
  const feel = (flags: FlagState): Pick<TrialScene, "warmth" | "feeling" | "values"> => {
    if (her === undefined) return { warmth: 0, feeling: feelingOf(0), values: {} };
    const w = warmthOf(game.flags, her.id, flags);
    const raw = Object.fromEntries(heartFlagsOf(game.flags, her.id).map((f) => [f.heart ?? f.name, Number(flags[f.name] ?? 0)]));
    return { warmth: Math.min(1, Math.max(0, w)), feeling: feelingOf(w), values: raw };
  };

  const t0 = now();
  const scenes: TrialScene[] = [];
  const beats: number[] = [];
  let lastSay: string | undefined;
  let suggestions: readonly Suggestion[] = [];
  let verdict: TrialReport["verdict"];
  let ending: TrialReport["ending"];
  let stuck: string | undefined;
  let stopped: TrialReport["stopped"] = "max-scenes";

  scenes: for (let n = 0; n < (o.maxScenes ?? MAX_SCENES); n += 1) {
    const g = withRun(game, run);
    const here = hereOf(walk);
    const s = g.screens.find((x) => x.id === here?.screen);
    if (here === undefined || s === undefined) {
      stuck = `the walk stands on ${here?.screen ?? "nothing"}, which neither the game nor the run holds`;
      break;
    }
    const started = now();
    if (s.landmark !== undefined) beats.push(s.landmark.beat);
    const talk: Talk[] = [];
    const scene = (flags: FlagState): TrialScene => ({ screenId: s.id, title: s.title, live: s.live !== undefined, ...(talk.length === 0 ? {} : { talk: [...talk] }), ...feel(flags), ms: Math.max(0, Math.round(now() - started)) });
    if (s.ending !== undefined) {
      ending = { screenId: s.id, name: s.ending.name };
      scenes.push(scene(here.flags));
      stopped = "ending";
      break;
    }
    const open: readonly string[] = offered(s, here.flags, takenOn(walk)).map((c) => c.id);
    const moves: HeartMove[] = [];
    let pick: string | undefined;
    if (s.live !== undefined && game.mechanics?.live !== undefined) {
      for (let t = 0; t < s.live.turnsMax; t += 1) {
        const asked = await say({ turn: TRIAL_TURN, prompt: trialPrompt(template, o.persona, her?.name ?? s.live.roleId, s, lastSay, suggestions, talk), schema: SAY_SCHEMA }).then(
          (r) => sayOf(r.json),
          (e: unknown) => err("unavailable", `the trial player could not answer: ${e instanceof Error ? e.message : String(e)}`),
        );
        if (!asked.ok) {
          stuck = asked.error.message;
          scenes.push(scene(here.flags));
          break scenes;
        }
        talk.push({ who: "player", text: asked.value });
        const history = talk.slice(0, -1);
        const a = await askLive({ game: g, screenId: s.id, flags: here.flags, open, history, text: asked.value }, live === undefined ? {} : { reason: live });
        if (!a.ok) {
          stuck = a.error.message;
          scenes.push(scene(here.flags));
          break scenes;
        }
        if (a.value === null) break;
        talk.push({ who: "role", text: a.value.say });
        lastSay = a.value.say;
        if (a.value.suggestions !== undefined) suggestions = a.value.suggestions;
        moves.push(...(a.value.moves ?? []));
        if (a.value.outcome !== undefined) {
          pick = a.value.outcome;
          break;
        }
      }
    }
    if (s.ask !== undefined) {
      const yes = askVerdict(s.ask, here.flags);
      pick = yes ? ASK_CHOICES.yes : ASK_CHOICES.no;
      const words = [...talk].reverse().find((x) => x.who === "role")?.text;
      verdict = { yes, reason: words ?? lastSay ?? (yes ? "yes" : "no") };
    }
    pick ??= open[0];
    const sets = her === undefined || values.length === 0 ? [] : movesToSets(capMoves(moves, values), her.id);
    // The live world, as the player plays it (packages/player/src/world: World.tsx, divert.ts): on a screen that is no ending
    // and no ask, the next scene is written ahead (or the director names the landmark); a way on from a written screen lands
    // there instead, and a way that names a scene not written yet lands there or on the next landmark. A failed write-ahead
    // is no scene, and the written way on is taken.
    let ahead: string | undefined;
    if (game.mechanics?.world !== undefined && s.ask === undefined) {
      const w = await nextScene(game, run, walk, { trial: o.persona, ...(world === undefined ? {} : { reason: world }) });
      if (w.ok) {
        run = w.value.run;
        ahead = "id" in w.value.next ? w.value.next.id : w.value.next.landmark;
      }
    }
    const g2 = withRun(game, run);
    const way = sets.length === 0 ? undefined : sets;
    let next: Walk = pick === undefined ? follow(g2, walk) : choose(g2, walk, pick, undefined, way);
    const took = next.length > walk.length ? hereOf(next) : undefined;
    if (took !== undefined && ahead !== undefined && !LIVE_SCREEN_RE.test(s.id) && ahead !== took.screen && ahead !== s.id && g2.screens.find((x) => x.id === took.screen)?.ending === undefined) {
      next = onto(g2, walk, pick, ahead, sets);
    } else if (next === walk && game.mechanics?.world !== undefined) {
      const to = ahead ?? nextLandmark(g2.screens, walk)?.screenId;
      if (to !== undefined) next = onto(g2, walk, pick, to, sets);
    }
    scenes.push(scene(hereOf(next)?.flags ?? here.flags));
    if (next === walk) {
      stuck = `no way on from ${s.id}${pick === undefined ? "" : ` by ${pick}`}`;
      break;
    }
    walk = next;
    ref.walk = next;
  }

  const report: TrialReport = {
    slug,
    persona: o.persona,
    at: new Date(now()).toISOString(),
    rev: game.updatedAt,
    ...(o.dry === true ? { dry: true as const } : {}),
    beats,
    scenes,
    ...(verdict === undefined ? {} : { verdict }),
    ...(ending === undefined ? {} : { ending }),
    stopped: stuck === undefined ? stopped : "stuck",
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
