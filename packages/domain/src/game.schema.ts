import { z } from "zod";

import { parseAt } from "./door.ts";
import { err, type Result } from "./errors.ts";
import {
  ASSIGN_OPS,
  ENDING_KINDS,
  FLAG_SHOW_AS,
  FLAG_TYPES,
  GAME_MAX,
  GAME_SLUG_RE,
  PIN_NOTE_MAX,
  PROMISE_MAX,
  type BranchProposal,
  type Game,
  type GameConcept,
  type Screen,
} from "./game.ts";
import { COND_OPS, depthOf, EXPR_MAX, leavesOf, type Expr } from "./gameExpr.ts";
import { gameLookSchema } from "./gameLook.schema.ts";
import { HEART_MAX, HEART_VALUE_RE } from "./gameHeart.ts";
import { gameMechanicsSchema } from "./gameMechanics.schema.ts";
import { WORLD_MAX } from "./gameWorld.ts";
import { voiceFactsSchema, voiceSettingsSchema } from "./voiceCast.ts";
import { ENTERS, LINE_BEATS, MOODS, MOTIONS, NO_MUSIC, POSES, STAGING_MAX, TRACK_KINDS, WEATHERS } from "./gameStaging.ts";

// THE GAME'S ONE DOOR (spark games). Everything that writes a game.json passes here first: the agent's writes
// through the MCP door, the screen modal's edits, a fixture. Budgets are held here; graph defects are not - a
// graph that parses can still be unplayable, and ./gameValidate.ts says so as findings, never as a refusal.

const words = (max: number) => z.string().trim().min(1).max(max);
const text = (max: number) => z.string().max(max);
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const screenId = z.string().regex(/^s-[0-9]{1,5}$/);
const at = z.string().min(10).max(40);
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const value = z.union([z.boolean(), z.number().finite(), z.string().max(64)]);

export { GAME_SLUG_RE };
export const TURN_ID_RE = /^[a-z0-9][a-z0-9-]{2,63}$/;

// Bounds, show and about are shapes here; whether they fit the flag (an int, min <= initial <= max, a role that exists)
// needs the whole game and is a finding (./gameValidate.ts), never a refusal.
const flag = z.strictObject({
  name: id,
  type: z.enum(FLAG_TYPES),
  values: z.array(id).min(2).max(32).optional(),
  initial: value,
  min: z.number().int().optional(),
  max: z.number().int().optional(),
  show: z
    .strictObject({ label: words(GAME_MAX.showLabel), as: z.enum(FLAG_SHOW_AS), up: words(GAME_MAX.notice).optional(), down: words(GAME_MAX.notice).optional() })
    .optional(),
  about: id.optional(),
  heart: z.string().regex(HEART_VALUE_RE).optional(),
});
const cond = z.strictObject({ flag: id, op: z.enum(COND_OPS), value });
const node: z.ZodType<Expr> = z.lazy(() =>
  z.union([
    cond,
    z.strictObject({ all: z.array(node).min(1).max(EXPR_MAX.leaves) }),
    z.strictObject({ any: z.array(node).min(1).max(EXPR_MAX.leaves) }),
    z.strictObject({ not: node }),
  ]),
);
/** A condition: one comparison, or `all` / `any` / `not` over conditions. */
export const exprSchema = node
  .refine((x) => depthOf(x) <= EXPR_MAX.depth, { message: `a condition nests at most ${EXPR_MAX.depth} deep` })
  .refine((x) => leavesOf(x).length <= EXPR_MAX.leaves, { message: `a condition holds at most ${EXPR_MAX.leaves} comparisons` });
const assign = z.strictObject({ flag: id, op: z.enum(ASSIGN_OPS), value });
const sets = z.array(assign).max(8);
const check = z.strictObject({
  stat: id.optional(),
  target: z.number().int().min(1).max(200),
  fail: z.strictObject({ to: screenId, sets: sets.optional() }),
});
const live = z.strictObject({
  roleId: id,
  goal: words(GAME_MAX.liveGoal),
  turnsMax: z.number().int().min(1).max(GAME_MAX.liveTurns),
  facts: z
    .array(z.strictObject({ text: words(GAME_MAX.liveFact), secret: z.literal(true).optional(), revealWhen: exprSchema.optional() }))
    .max(GAME_MAX.liveFacts),
});
const choice = z.strictObject({
  id,
  label: words(GAME_MAX.choice),
  to: screenId,
  when: exprSchema.optional(),
  closed: z.enum(["hide", "lock"]).optional(),
  closedNote: words(GAME_MAX.closedNote).optional(),
  once: z.literal(true).optional(),
  sets: sets.optional(),
  check: check.optional(),
});
const route = z.strictObject({ id, to: screenId, when: exprSchema.optional(), sets: sets.optional() });
/** For the live world's door (./gameWorld.schema.ts), which lets a live scene's ways reach `l-` screens. */
export { choice as choiceSchema, route as routeSchema };
const staging = z.strictObject({
  enter: z.enum(ENTERS).optional(),
  motion: z.enum(MOTIONS).optional(),
  mood: z.enum(MOODS).optional(),
  weather: z.enum(WEATHERS).optional(),
  music: id.optional(),
  sfx: id.optional(),
});
const take = z.strictObject({ id, blobSha: sha, voiceId: z.string().min(1).max(64), chars: z.number().int().min(0), at, textHash: z.string().regex(/^[0-9a-f]{14}$/).optional(), model: z.string().min(1).max(64).optional(), settings: voiceSettingsSchema.optional(), dry: z.literal(true).optional() });
const line = z.strictObject({
  id,
  roleId: id,
  text: words(GAME_MAX.line),
  direction: words(GAME_MAX.direction).optional(),
  takes: z.array(take).max(20),
  active: id.optional(),
  when: exprSchema.optional(),
  pose: z.enum(POSES).optional(),
  sfx: id.optional(),
  beat: z.enum(LINE_BEATS).optional(),
});
const drift = z.strictObject({
  identity: z.enum(["holds", "drifts"]),
  room: z.enum(["holds", "drifts"]),
  wardrobe: z.enum(["holds", "drifts"]),
  reason: z.string().max(140),
  by: z.string().min(1).max(40),
});
const variant = z.strictObject({
  id,
  blobSha: sha,
  prompt: z.string().min(1).max(4000),
  refs: z.array(z.string().regex(/^(plate|sheet):[a-z0-9][a-z0-9_-]{0,63}$/)).max(3),
  drift: drift.optional(),
  at,
  artId: id.optional(),
});

const landmark = z.strictObject({ beat: z.number().int().min(1).max(WORLD_MAX.beat), withinScenes: z.number().int().min(0).max(WORLD_MAX.withinScenes) });
const ask = z.strictObject({ roleId: id, yes: exprSchema });

export const screenSchema = z.strictObject({
  id: screenId,
  title: words(GAME_MAX.title),
  happens: text(GAME_MAX.happens),
  locationId: id,
  roleIds: z.array(id).max(8),
  lines: z.array(line).max(GAME_MAX.linesPerScreen),
  choices: z.array(choice).max(GAME_MAX.choicesPerScreen),
  ending: z.strictObject({ kind: z.enum(ENDING_KINDS), name: words(GAME_MAX.title) }).optional(),
  image: z
    .strictObject({ variants: z.array(variant).max(GAME_MAX.variants), picked: id.optional() })
    .optional(),
  sets: sets.optional(),
  next: z.array(route).min(1).max(GAME_MAX.routes).optional(),
  timer: z.strictObject({ seconds: z.number().int().min(STAGING_MAX.timerMin).max(STAGING_MAX.timerMax), choiceId: id }).optional(),
  staging: staging.optional(),
  live: live.optional(),
  landmark: landmark.optional(),
  ask: ask.optional(),
});

export const conceptSchema = z.strictObject({
  id,
  title: words(GAME_MAX.title),
  premise: words(GAME_MAX.premise),
  look: words(GAME_MAX.look),
  roles: z.array(z.strictObject({ name: words(GAME_MAX.title), card: words(GAME_MAX.card) })).min(1).max(12),
  picked: z.literal(true).optional(),
});

const proposal = z.strictObject({
  id,
  from: screenId,
  options: z.array(z.array(screenSchema).min(1).max(12)).length(3),
  kept: z.array(z.number().int().min(0).max(2)).max(3).optional(),
});

const seconds = z.number().finite().min(0).max(3600);
const track = z.strictObject({
  id: id.refine((x) => x !== NO_MUSIC, { message: `a track may not be called ${NO_MUSIC}: that is a screen's word for silence` }),
  name: words(GAME_MAX.title),
  kind: z.enum(TRACK_KINDS),
  blobSha: sha,
  seconds,
  loopFrom: seconds.optional(),
  loopTo: seconds.optional(),
  gainDb: z.number().finite().min(-40).max(12).optional(),
  takeId: z.string().min(1).max(128).optional(),
});
// tiger C1: a walk's failed rolls (indexes into its picks), shared by a kept walk and a say's walk.
const WALK_PICKS = 500;
const walkFails = z.array(z.number().int().min(0).max(WALK_PICKS - 1)).min(1).max(WALK_PICKS);
const walkTest = z.strictObject({
  id,
  name: words(GAME_MAX.title),
  picks: z.array(id).max(WALK_PICKS),
  expect: z.strictObject({
    screen: screenId.optional(),
    flags: z.array(cond).max(16).optional(),
    // tiger C1
    closed: z.array(id).min(1).max(GAME_MAX.choicesPerScreen).optional(),
    open: z.array(id).min(1).max(GAME_MAX.choicesPerScreen).optional(),
    unsaid: z.array(id).min(1).max(GAME_MAX.linesPerScreen).optional(),
  }),
  // tiger C1
  fails: walkFails.optional(),
  note: words(PIN_NOTE_MAX).optional(),
});

// tiger L1: a promise in one of its four closed forms, with the walk that breaks it (./gamePromise.ts proves it).
const promiseRule = z.discriminatedUnion("kind", [
  z
    .strictObject({ kind: z.literal("never"), screen: screenId, choice: id.optional(), line: id.optional(), when: exprSchema.optional(), otherwise: z.literal("open").optional() })
    .refine((r) => r.choice === undefined || r.line === undefined, { message: "a promise names a choice or a line, not both" })
    .refine((r) => r.otherwise === undefined || (r.choice !== undefined && r.when !== undefined), { message: "otherwise: open needs a choice and a when" }),
  z.strictObject({ kind: z.literal("once"), screen: screenId, choice: id.optional(), line: id.optional() }).refine((r) => r.choice === undefined || r.line === undefined, { message: "a promise names a choice or a line, not both" }),
  z.strictObject({ kind: z.literal("reaches"), screen: screenId, when: exprSchema }),
  z.strictObject({ kind: z.literal("matters"), screen: screenId, choices: z.tuple([id, id]).refine(([a, b]) => a !== b, { message: "two different choices" }).optional() }),
]);
const gamePromise = z.strictObject({
  id,
  says: words(PROMISE_MAX.says),
  holds: promiseRule,
  from: z.strictObject({ picks: z.array(id).max(WALK_PICKS), fails: walkFails.optional() }),
  kept: z.literal(true).optional(),
});
export const promiseSchema = gamePromise;

export const gameSchema = z.strictObject({
  slug: z.string().regex(GAME_SLUG_RE),
  title: words(GAME_MAX.title),
  concepts: z.array(conceptSchema).max(9),
  start: screenId.optional(),
  flags: z.array(flag).max(GAME_MAX.flags),
  roles: z
    .array(
      z.strictObject({
        id,
        name: words(GAME_MAX.title),
        card: words(GAME_MAX.card),
        characterId: z.string().regex(/^chr:[a-z0-9][a-z0-9_-]{0,63}$/).optional(),
        voiceId: z.string().min(1).max(64).optional(),
        voice: voiceFactsSchema.optional(),
        sheetSha: sha.optional(),
        portraits: z
          .array(z.strictObject({ pose: z.enum(POSES), blobSha: sha, at, dry: z.literal(true).optional() }))
          .max(POSES.length)
          .refine((ps) => new Set(ps.map((p) => p.pose)).size === ps.length, { message: "a role holds two portraits of one pose" })
          .optional(),
        voiceDry: z.literal(true).optional(),
        heart: z
          .strictObject({
            wants: words(HEART_MAX.wants),
            values: z.array(words(HEART_MAX.item)).max(HEART_MAX.items),
            dislikes: z.array(words(HEART_MAX.item)).max(HEART_MAX.items),
            secrets: z.array(z.strictObject({ text: words(GAME_MAX.liveFact), secret: z.literal(true).optional(), revealWhen: exprSchema.optional() })).max(HEART_MAX.secrets),
          })
          .optional(),
      }),
    )
    .max(24),
  locations: z
    .array(z.strictObject({ id, name: words(GAME_MAX.title), card: words(GAME_MAX.card), plateSha: sha.optional(), music: id.optional(), weather: z.enum(WEATHERS).optional() }))
    .max(64),
  screens: z
    .array(screenSchema)
    .max(GAME_MAX.screens)
    .refine((ss) => new Set(ss.map((s) => s.id)).size === ss.length, { message: "two screens share one id" }),
  narrator: z.strictObject({ voiceId: z.string().min(1).max(64), voice: voiceFactsSchema, voiceDry: z.literal(true).optional() }).optional(),
  proposals: z.array(proposal).max(200).optional(),
  look: gameLookSchema.optional(),
  tracks: z
    .array(track)
    .max(STAGING_MAX.tracks)
    .refine((ts) => new Set(ts.map((t) => t.id)).size === ts.length, { message: "two tracks share one id" })
    .optional(),
  retired: z.array(screenId).max(10_000).optional(),
  tests: z.array(walkTest).max(GAME_MAX.tests).optional(),
  // tiger L1
  promises: z
    .array(gamePromise)
    .max(PROMISE_MAX.promises)
    .refine((ps) => new Set(ps.map((p) => p.id)).size === ps.length, { message: "two promises share one id" })
    .optional(),
  mechanics: gameMechanicsSchema.optional(),
  world: z.strictObject({ tone: words(WORLD_MAX.tone), limits: z.array(words(WORLD_MAX.limit)).max(WORLD_MAX.limits) }).optional(),
  readOnly: z.strictObject({ owner: z.string().min(1).max(80), ownerName: z.string().min(1).max(80).optional(), at }).optional(),
  createdAt: at,
  updatedAt: at,
});

/** The whole game. A screen may not carry a removed screen's id: a save that names the old one would land on the new.
 *  Proposals are not asked: one kept before the removal still names the id, and a new one is refused by its writer. */
export function parseGame(input: unknown): Result<Game> {
  const r = parseAt("game", gameSchema, input);
  if (!r.ok) return r;
  const gone = new Set(r.value.retired ?? []);
  const back = r.value.screens.find((s) => gone.has(s.id));
  return back === undefined ? r : err("invalid", `game: screens: ${back.id} was removed from the game, and a removed screen's id is not used again`, { detail: "game" });
}
export function parseScreen(input: unknown): Result<Screen> {
  return parseAt("game screen", screenSchema, input);
}
export function parseConcept(input: unknown): Result<GameConcept> {
  return parseAt("game concept", conceptSchema, input);
}
export function parseProposal(input: unknown): Result<BranchProposal> {
  return parseAt("branch proposal", proposal, input);
}

// THE RELAY (lib/games/relay.ts, after lib/yue2/labRelay.ts): the owner says (`games.say`), the outside agent
// answers (`games.turn`). A turn points at what it changed; the page reads the game itself, never the turn's copy.

export const gameSaySchema = z.strictObject({
  slug: z.string().regex(GAME_SLUG_RE),
  turnId: z.string().regex(TURN_ID_RE),
  text: words(2000),
  /** The screen the owner had open, if any. */
  focus: screenId.optional(),
  // tiger C1: the walk the owner played to `focus` (picks from the start, failed rolls), and the choice or line pressed there.
  // Named `walk`: `at` is the say's time.
  walk: z
    .strictObject({ picks: z.array(id).max(WALK_PICKS), fails: walkFails.optional(), lineId: id.optional(), choiceId: id.optional() })
    .optional(),
  at,
});
export type GameSay = z.infer<typeof gameSaySchema>;
/** tiger C1: a say's walk. */
export type SayWalk = NonNullable<GameSay["walk"]>;

export const gameTurnSchema = z.strictObject({
  slug: z.string().regex(GAME_SLUG_RE),
  turnId: z.string().regex(TURN_ID_RE),
  /** The say it answers. */
  replyTo: z.string().regex(TURN_ID_RE).optional(),
  text: words(2000),
  /** Screens the turn wrote, concepts or a proposal it put up, a receipt it asked for. */
  screens: z.array(screenId).max(200).optional(),
  proposalId: id.optional(),
  receiptId: z.string().min(1).max(80).optional(),
  at,
});
export type GameTurn = z.infer<typeof gameTurnSchema>;

export function parseGameSay(input: unknown): Result<GameSay> {
  return parseAt("games say", gameSaySchema, input);
}
export function parseGameTurn(input: unknown): Result<GameTurn> {
  return parseAt("games turn", gameTurnSchema, input);
}
