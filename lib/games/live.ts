import { readFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";
import { NARRATOR, type Choice, type Game, type LiveFact, type Role, type Screen, type ScreenLive } from "@gt/domain/game";
import { holds, offered, type FlagState } from "@gt/domain/gamePlay";
import type { HeartMove, Suggestion } from "@gt/domain/gameHeart";
import { POSES, type Pose } from "@gt/domain/gameStaging";

import { reason as routerReason } from "../text/router.ts";
import type { TextRequest, TextResult, TurnClass } from "../text/types.ts";

// A LIVE SCREEN'S ONE ANSWER (spark game-mechanics WP-6; docs/games-engine.md "Mechanics (stage 2)" and E3). The player
// questions a role in their own words; the role answers, and may name ONE open choice of the screen as the outcome, which
// the player then applies exactly as a click. The model never writes a flag, so the search is unchanged: the choices
// already are the outcomes.
//
// WHAT THE MODEL IS GIVEN is decided here and nowhere else: the speaker's name and card, the scene, the goal, every fact
// with no `secret` and each secret whose `revealWhen` holds under the flags NOW (a secret with no `revealWhen` never
// does - a secret is held back until the story says), the open choices as the only outcomes, and the history. What it was
// never given it cannot leak. The player's words go in JSON-quoted inside a delimited block the prompt names as data.
//
// WHAT COMES BACK passes one door (`answerOf`): `say` 1..400, `pose` one of POSES else dropped, `outcome` an open id
// else dropped, any other key dropped. Anything that does not parse, an engine that cannot answer (a signed-out seat, a
// hosted box: the `game-live` turn plans the seat alone and no paid rung), or an answer later than 8 s is NO answer:
// null, and the choices simply appear. Prompt: pipeline/GAME-LIVE-PROMPT.md, read per call (a prompt is code).

export type ReasonFn = (req: TextRequest) => Promise<TextResult>;

export const GAME_LIVE_TURN = "game-live" satisfies TurnClass;
export const PROMPT_FILE = path.join("pipeline", "GAME-LIVE-PROMPT.md");
/** The live screen's own ceiling: later than this, the choices appear. */
export const LIVE_TIMEOUT_MS = 8_000;
export const LIVE_SAY_MAX = 400;
/** What the player may type in one turn. */
export const LIVE_ASK_MAX = 240;
/** Both sides of the most turns a screen can have (GAME_MAX.liveTurns = 8). */
export const LIVE_HISTORY_MAX = 16;

export type LiveTurn = { readonly who: "player" | "role"; readonly text: string };
/** (spark dating-sim) On a game with mechanics `heart`: `suggestions` are three lines the player may pick (one per tone),
 *  `moves` the hidden values this answer would move (the PLAYER caps them per talk, ./gameHeart.ts capMoves). WP-B. */
export type LiveAnswer = { readonly say: string; readonly pose?: Pose; readonly outcome?: string; readonly suggestions?: readonly Suggestion[]; readonly moves?: readonly HeartMove[] };

/** One turn asked: the game as the store holds it, where the player stands, and their words. `open` is the player's own
 *  list of open choice ids (it alone sees `once` taken on the walk); the outcomes are its meet with what the flags open. */
export type LiveAsk = {
  readonly game: Game;
  readonly screenId: string;
  readonly flags: FlagState;
  readonly open?: readonly string[];
  readonly history: readonly LiveTurn[];
  readonly text: string;
};

export type LiveDeps = {
  readonly reason?: ReasonFn;
  /** The prompt template; absent = read from PROMPT_FILE. */
  readonly template?: string;
  readonly timeoutMs?: number;
  /** The rate gate (./liveRate.ts), asked after the screen is known to be live and before the seat is. */
  readonly slot?: () => boolean;
};

/** What a live turn stands on. */
export type LiveScene = { readonly screen: Screen; readonly live: ScreenLive; readonly role: Role; readonly facts: readonly string[]; readonly choices: readonly Choice[] };

/** The facts the speaker may use under `flags`: every one that is no secret, and each secret whose condition holds. */
export function factsFor(facts: readonly LiveFact[], flags: FlagState): readonly string[] {
  return facts.filter((f) => f.secret !== true || (f.revealWhen !== undefined && holds(f.revealWhen, flags))).map((f) => f.text);
}

/** The screen a live turn may run on, or why not: live switched on for the game, the screen live, its speaker a role. */
export function liveScene(game: Game, screenId: string, flags: FlagState, open?: readonly string[]): Result<LiveScene> {
  if (game.mechanics?.live === undefined) return err("refused", `${game.slug} has live play switched off`);
  const screen = game.screens.find((s) => s.id === screenId);
  if (screen === undefined) return err("not-found", `${game.slug} has no screen ${screenId}`);
  const live = screen.live;
  if (live === undefined) return err("refused", `${screenId} is not a live screen`);
  const role = live.roleId === NARRATOR ? undefined : game.roles.find((r) => r.id === live.roleId);
  if (role === undefined) return err("invalid", `${screenId} is questioned as ${live.roleId}, which is not a role of ${game.slug}`);
  const mine = open === undefined ? undefined : new Set(open);
  const choices = offered(screen, flags).filter((c) => mine === undefined || mine.has(c.id));
  return ok({ screen, live, role, facts: factsFor(live.facts, flags), choices });
}

/** Turns the player has had. */
export const playerTurns = (history: readonly LiveTurn[]): number => history.filter((t) => t.who === "player").length;

const quoted = (s: string): string => JSON.stringify(s);
const listed = (rows: readonly string[], none: string): string => (rows.length === 0 ? none : rows.map((r) => `- ${r}`).join("\n"));

/** The whole prompt for one turn. Pure, so a test reads exactly what would be sent. The slots are filled in ONE pass, so
 *  words that spell a slot are never expanded. */
export function livePrompt(template: string, scene: LiveScene, history: readonly LiveTurn[], text: string): string {
  const name = scene.role.name;
  const slots: Readonly<Record<string, string>> = {
    ROLE_NAME: name,
    ROLE_CARD: scene.role.card,
    SCENE: `${scene.screen.title}. ${scene.screen.happens}`,
    GOAL: scene.live.goal,
    FACTS: listed(scene.facts, "- (nothing beyond who you are)"),
    CHOICES: listed(scene.choices.map((c) => `\`${c.id}\` - ${c.label}`), "- (none: name no outcome)"),
    POSES: POSES.join(", "),
    HISTORY: history.length === 0 ? "(nothing yet)" : history.map((t) => `${t.who === "player" ? "Player" : name}: ${quoted(t.text)}`).join("\n"),
    PLAYER: quoted(text),
  };
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (all, key: string) => slots[key] ?? all);
}

/** The schema the router is handed: loose on purpose about which pose or outcome, because a wrong one is DROPPED by
 *  `answerOf`, not refused with the whole answer. */
export const LIVE_SCHEMA: Record<string, unknown> = {
  type: "object",
  required: ["say"],
  properties: { say: { type: "string", maxLength: LIVE_SAY_MAX }, pose: { type: "string" }, outcome: { type: "string" } },
};

const answerSchema = z.object({ say: z.string().trim().min(1).max(LIVE_SAY_MAX), pose: z.unknown().optional(), outcome: z.unknown().optional() });
const isPose = (x: unknown): x is Pose => typeof x === "string" && (POSES as readonly string[]).includes(x);

/** A model's answer through the door: `say`, the pose when it is one, the outcome when it is open; or null. */
export function answerOf(raw: unknown, openIds: readonly string[]): LiveAnswer | null {
  const r = parseAt("game-live", answerSchema, raw);
  if (!r.ok) return null;
  const { say, pose, outcome } = r.value;
  return { say, ...(isPose(pose) ? { pose } : {}), ...(typeof outcome === "string" && openIds.includes(outcome) ? { outcome } : {}) };
}

/** The prompt file as it is sent: comments stripped, line ends normalised. */
export const stripComments = (md: string): string => md.replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, "").trim();

export async function promptText(at: string = path.join(process.cwd(), PROMPT_FILE)): Promise<Result<string>> {
  try {
    return ok(stripComments(await readFile(at, "utf8")));
  } catch {
    return err("unavailable", `the prompt file ${path.relative(process.cwd(), at)} is missing - it is part of the code`);
  }
}

function told(why: string, slug: string, screenId: string): null {
  console.log(`[game-live] ${slug} ${screenId}: no answer (${why}); the choices appear`);
  return null;
}

/**
 * One live turn. A Result error is a request that is not live play (the mechanic off, a screen that is not live, words
 * past their bound, the rate); `ok(null)` is live play with no answer this time (the turns ran out, the seat could not
 * answer, it was late, it answered outside the door), and the player shows the choices.
 */
export async function askLive(a: LiveAsk, d: LiveDeps = {}): Promise<Result<LiveAnswer | null>> {
  const scene = liveScene(a.game, a.screenId, a.flags, a.open);
  if (!scene.ok) return scene;
  const text = a.text.trim();
  if (text === "") return err("invalid", "a live turn needs words");
  if (text.length > LIVE_ASK_MAX) return err("invalid", `a live turn is at most ${LIVE_ASK_MAX} characters (this one is ${text.length})`);
  if (a.history.length > LIVE_HISTORY_MAX) return err("invalid", `a live history holds at most ${LIVE_HISTORY_MAX} turns`);
  if (playerTurns(a.history) >= scene.value.live.turnsMax) return ok(told("the turns ran out", a.game.slug, a.screenId));
  if (d.slot !== undefined && !d.slot()) return err("refused", "one live turn per 2 seconds per game", { detail: "rate" });
  const template = d.template === undefined ? await promptText() : ok(d.template);
  if (!template.ok) return template;

  const prompt = livePrompt(template.value, scene.value, a.history, text);
  const openIds = scene.value.choices.map((c) => c.id);
  const reason = d.reason ?? routerReason;
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => {
      ctl.abort();
      resolve("late");
    }, d.timeoutMs ?? LIVE_TIMEOUT_MS);
  });
  const asked = reason({ turn: GAME_LIVE_TURN, prompt, schema: LIVE_SCHEMA, signal: ctl.signal }).then(
    (out) => ({ out }),
    (e: unknown) => ({ failed: e instanceof Error ? e.message : String(e) }),
  );
  try {
    const got = await Promise.race([asked, late]);
    if (got === "late") return ok(told(`later than ${d.timeoutMs ?? LIVE_TIMEOUT_MS} ms`, a.game.slug, a.screenId));
    if ("failed" in got) return ok(told(got.failed.slice(0, 200), a.game.slug, a.screenId));
    const answer = answerOf(got.out.json, openIds);
    return ok(answer ?? told("the answer was outside its shape", a.game.slug, a.screenId));
  } finally {
    clearTimeout(timer);
  }
}
