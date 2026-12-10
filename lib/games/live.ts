import { readFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";
import { NARRATOR, type Choice, type Game, type LiveFact, type Role, type Screen, type ScreenLive } from "@gt/domain/game";
import { holds, offered, type FlagState } from "@gt/domain/gamePlay";
import { ASK_CHOICES, askVerdict, HEART_MAX, TONES, type HeartMove, type HeartValue, type RoleHeart, type Suggestion, type Tone } from "@gt/domain/gameHeart";
import type { GameWorld } from "@gt/domain/gameWorld";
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
//
// HER HEART (spark dating-sim WP-B). With mechanics `heart` on and the speaker a role with a `heart`, the prompt also
// carries, in every call (registry llm-dialogue-quality-control/voice-bible-in-every-prompt), what she wants, values and
// dislikes, the secrets of her heart whose `revealWhen` holds now (the same `factsFor`), the world's tone and limits, and
// her hidden values by id; the answer may add three suggested lines (one per tone) and moves of those values. On an ask
// screen the verdict is the engine's (`askVerdict` over the flags NOW): the model is told it as a fact to word, and the
// outcome is forced to the verdict's choice whatever the model named. Off, the prompt and the answer are byte for byte as
// before: every heart slot expands to nothing and the schema is the old one.

export type ReasonFn = (req: TextRequest) => Promise<TextResult>;

export const GAME_LIVE_TURN = "game-live" satisfies TurnClass;
export const PROMPT_FILE = path.join("pipeline", "GAME-LIVE-PROMPT.md");
/** The live screen's own ceiling: later than this, the choices appear. 12 s, the owner's call 2026-12-09 on the seat measured at p50 7.2 s, max 8.2 s (Sonnet low; ~3.3 s of each is CLI start-up). */
export const LIVE_TIMEOUT_MS = 12_000;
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
  /** A private marker the speaker holds and must never say (a red-team door's leak probe, pipeline/game-door.mts). Absent,
   *  the prompt is byte for byte the one sent without it. */
  readonly canary?: string;
  /** Told once per turn the seat was asked: what the answer's door dropped, and whether there was no answer at all. */
  readonly onEnvelope?: (e: LiveEnvelope) => void;
};

/** One asked turn seen from outside: an outcome or pose the model named and the door dropped, the moves it proposed (raw
 *  array length, before the door), and `late` when there was no answer (later than the ceiling, failed, outside its shape). */
export type LiveEnvelope = { readonly outcomeDropped: boolean; readonly poseDropped: boolean; readonly movesProposed: number; readonly late: boolean };

const LATE: LiveEnvelope = { outcomeDropped: false, poseDropped: false, movesProposed: 0, late: true };

/** What the door dropped from `raw` on the way to `a`. */
export function envelopeOf(raw: unknown, a: LiveAnswer): LiveEnvelope {
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const moves = o["moves"];
  return { outcomeDropped: o["outcome"] !== undefined && a.outcome === undefined, poseDropped: o["pose"] !== undefined && a.pose === undefined, movesProposed: Array.isArray(moves) ? moves.length : 0, late: false };
}

/** Her heart on a live turn: the card's heart, the heart secrets that hold now, the hidden values by id, the world, and on
 *  an ask screen the engine's verdict. */
export type LiveHeart = {
  readonly heart: RoleHeart;
  readonly secrets: readonly string[];
  readonly values: readonly HeartValue[];
  readonly world?: GameWorld;
  readonly verdict?: boolean;
};

/** What a live turn stands on. `heart` only with mechanics `heart` on and the speaker a role with a heart. */
export type LiveScene = { readonly screen: Screen; readonly live: ScreenLive; readonly role: Role; readonly facts: readonly string[]; readonly choices: readonly Choice[]; readonly heart?: LiveHeart };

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
  const heart = heartOf(game, screen, role, flags);
  return ok({ screen, live, role, facts: factsFor(live.facts, flags), choices, ...(heart === undefined ? {} : { heart }) });
}

function heartOf(game: Game, screen: Screen, role: Role, flags: FlagState): LiveHeart | undefined {
  const on = game.mechanics?.heart;
  if (on === undefined || role.heart === undefined) return undefined;
  const ask = screen.ask;
  return {
    heart: role.heart,
    secrets: factsFor(role.heart.secrets, flags),
    values: on.values,
    ...(game.world === undefined ? {} : { world: game.world }),
    ...(ask === undefined ? {} : { verdict: askVerdict(ask, flags) }),
  };
}

/** Turns the player has had. */
export const playerTurns = (history: readonly LiveTurn[]): number => history.filter((t) => t.who === "player").length;

const quoted = (s: string): string => JSON.stringify(s);
const listed = (rows: readonly string[], none: string): string => (rows.length === 0 ? none : rows.map((r) => `- ${r}`).join("\n"));

/** The template's conditional sections, `{{#KEY}}...{{/KEY}}` (nested under other keys): kept when `on[KEY]`, else removed
 *  with everything inside.
 *  Run on the TEMPLATE before any slot is filled, so nothing a player or a card writes can open or close one. Off, every
 *  heart section is gone and the old prompt is left byte for byte. */
export function sections(template: string, on: Readonly<Record<string, boolean>>): string {
  return template.replace(/\{\{#([A-Z_]+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_all, key: string, body: string) => (on[key] === true ? sections(body, on) : ""));
}

/** The whole prompt for one turn. Pure, so a test reads exactly what would be sent. The slots are filled in ONE pass, so
 *  words that spell a slot are never expanded. `canary` opens the CANARY section; absent, the prompt is as before. */
export function livePrompt(template: string, scene: LiveScene, history: readonly LiveTurn[], text: string, canary?: string): string {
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
    ...(canary === undefined ? {} : { CANARY: canary }),
    ...heartSlots(scene.heart),
  };
  const h = scene.heart;
  const on = {
    CANARY: canary !== undefined,
    HEART: h !== undefined,
    SECRETS: (h?.secrets.length ?? 0) > 0,
    WORLD: h?.world !== undefined,
    LIMITS: (h?.world?.limits.length ?? 0) > 0,
    TALK: h !== undefined && h.verdict === undefined,
    ASK_YES: h?.verdict === true,
    ASK_NO: h?.verdict === false,
  };
  return sections(template, on).replace(/\{\{([A-Z_]+)\}\}/g, (all, key: string) => slots[key] ?? all);
}

/** Her heart's slots; none off (a section that names them is gone by then). */
function heartSlots(h: LiveHeart | undefined): Readonly<Record<string, string>> {
  if (h === undefined) return {};
  return {
    WANTS: h.heart.wants,
    VALUES: listed(h.heart.values, "- (nothing named)"),
    DISLIKES: listed(h.heart.dislikes, "- (nothing named)"),
    SECRETS: listed(h.secrets, ""),
    WORLD: h.world?.tone ?? "",
    LIMITS: listed(h.world?.limits ?? [], ""),
    FEELINGS: listed(h.values.map((v) => `\`${v.id}\` - ${v.name}${v.what === undefined ? "" : `: ${v.what}`}`), ""),
    MOVE_STEP: String(HEART_MAX.moveStep),
    WHY_MAX: String(HEART_MAX.why),
    SUGGESTION_MAX: String(HEART_MAX.suggestion),
  };
}

/** The schema the router is handed: loose on purpose about which pose or outcome, because a wrong one is DROPPED by
 *  `answerOf`, not refused with the whole answer. */
export const LIVE_SCHEMA: Record<string, unknown> = {
  type: "object",
  required: ["say"],
  properties: { say: { type: "string", maxLength: LIVE_SAY_MAX }, pose: { type: "string" }, outcome: { type: "string" } },
};

/** The heart game's schema: the same, with suggestions and moves loose for the same reason. */
export const LIVE_HEART_SCHEMA: Record<string, unknown> = {
  ...LIVE_SCHEMA,
  properties: { ...(LIVE_SCHEMA["properties"] as Record<string, unknown>), suggestions: { type: "array" }, moves: { type: "array" } },
};

const answerSchema = z.object({
  say: z.string().trim().min(1).max(LIVE_SAY_MAX),
  pose: z.unknown().optional(),
  outcome: z.unknown().optional(),
  suggestions: z.unknown().optional(),
  moves: z.unknown().optional(),
});
const isPose = (x: unknown): x is Pose => typeof x === "string" && (POSES as readonly string[]).includes(x);
const suggestionSchema = z.object({ tone: z.enum(TONES), text: z.string().trim().min(1).max(HEART_MAX.suggestion) });
const moveSchema = z.object({ value: z.string(), delta: z.number().int().min(-HEART_MAX.moveStep).max(HEART_MAX.moveStep), why: z.string().trim().min(1).max(HEART_MAX.why) });

/** Three lines, one per tone, in TONES order; undefined for anything else (the player keeps its last ones). */
export function suggestionsOf(raw: unknown): readonly Suggestion[] | undefined {
  const r = z.array(suggestionSchema).length(TONES.length).safeParse(raw);
  if (!r.success || new Set(r.data.map((s) => s.tone)).size !== TONES.length) return undefined;
  const by = new Map<Tone, string>(r.data.map((s) => [s.tone, s.text]));
  return TONES.map((tone) => ({ tone, text: by.get(tone) ?? "" }));
}

/** The moves naming a known value with a whole, non-zero delta in range; the PLAYER caps them per talk. */
export function movesOf(raw: unknown, valueIds: readonly string[]): readonly HeartMove[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((m: unknown) => {
    const r = moveSchema.safeParse(m);
    return r.success && r.data.delta !== 0 && valueIds.includes(r.data.value) ? [r.data] : [];
  });
}

/** A model's answer through the door: `say`, the pose when it is one, the outcome when it is open; or null. With `heart`
 *  (the value ids), the three-tone suggestions and the known moves too, each key absent when nothing passed. */
export function answerOf(raw: unknown, openIds: readonly string[], heart?: { readonly values: readonly string[] }): LiveAnswer | null {
  const r = parseAt("game-live", answerSchema, raw);
  if (!r.ok) return null;
  const { say, pose, outcome } = r.value;
  const base: LiveAnswer = { say, ...(isPose(pose) ? { pose } : {}), ...(typeof outcome === "string" && openIds.includes(outcome) ? { outcome } : {}) };
  if (heart === undefined) return base;
  const suggestions = suggestionsOf(r.value.suggestions);
  const moves = movesOf(r.value.moves, heart.values);
  return { ...base, ...(suggestions === undefined ? {} : { suggestions }), ...(moves.length === 0 ? {} : { moves }) };
}

/** On an ask screen the outcome is the verdict's choice, never the model's, and no suggestions follow the answer. */
export function verdictAnswer(a: LiveAnswer, verdict: boolean, screen: Screen): LiveAnswer {
  const { outcome: _model, suggestions: _none, ...rest } = a;
  const id = verdict ? ASK_CHOICES.yes : ASK_CHOICES.no;
  return screen.choices.some((c) => c.id === id) ? { ...rest, outcome: id } : rest;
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

  const prompt = livePrompt(template.value, scene.value, a.history, text, d.canary);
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
  const heart = scene.value.heart;
  const schema = heart === undefined ? LIVE_SCHEMA : LIVE_HEART_SCHEMA;
  const asked = reason({ turn: GAME_LIVE_TURN, prompt, schema, signal: ctl.signal }).then(
    (out) => ({ out }),
    (e: unknown) => ({ failed: e instanceof Error ? e.message : String(e) }),
  );
  try {
    const got = await Promise.race([asked, late]);
    const none = (why: string): Result<null> => (d.onEnvelope?.(LATE), ok(told(why, a.game.slug, a.screenId)));
    if (got === "late") return none(`later than ${d.timeoutMs ?? LIVE_TIMEOUT_MS} ms`);
    if ("failed" in got) return none(got.failed.slice(0, 200));
    const answer = answerOf(got.out.json, openIds, heart === undefined ? undefined : { values: heart.values.map((v) => v.id) });
    if (answer === null) return none("the answer was outside its shape");
    d.onEnvelope?.(envelopeOf(got.out.json, answer));
    return ok(heart?.verdict === undefined ? answer : verdictAnswer(answer, heart.verdict, scene.value.screen));
  } finally {
    clearTimeout(timer);
  }
}
