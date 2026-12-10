import type { Cond, Expr, FlagValue } from "./gameExpr.ts";
import type { GameLook } from "./gameLook.ts";
import type { GameMechanics } from "./gameMechanics.ts";
import type { LineBeat, Pose, Staging, Track, Weather } from "./gameStaging.ts";
import type { Drift } from "./productionGraph.ts";
import type { VoiceFacts, VoiceSettings } from "./voiceCast.ts";

// A DECISION-STORY GAME (spark games, 2026-11-22). A game is a directed graph of SCREENS: each screen is one
// picture (drawn three times, one picked), what happens on it, the lines its roles speak, and the choices that
// lead on. Branches may merge (a DAG, not a tree), and choices may read and write DECLARED flags - the registry's
// branching-narrative-graph-validation: a variable is a graph-wide contract, so every flag is named once with its
// type, domain and initial value, and ./gameValidate.ts checks the graph on every save.
//
// The zod door is ./game.schema.ts. Absent values are OMITTED keys, never null and never 0. The stage is derived
// (gameStageOf), never stored: a stored stage is a second authority over what the screens already say.

export const GAME_STAGES = ["concepts", "outline", "screens", "art", "cast", "lines", "playable"] as const;
export type GameStage = (typeof GAME_STAGES)[number];

export const FLAG_TYPES = ["bool", "int", "enum"] as const;
export type FlagType = (typeof FLAG_TYPES)[number];
export const ASSIGN_OPS = ["set", "add"] as const;
export type AssignOp = (typeof ASSIGN_OPS)[number];
export const ENDING_KINDS = ["good", "bad", "neutral"] as const;
export type EndingKind = (typeof ENDING_KINDS)[number];

/** The speaker id of a line no role speaks. */
export const NARRATOR = "narrator";

/** What a game is called in a path, a store and a save. */
export const GAME_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

/** Text budgets (registry node-text-budget-and-localization-surface): inputs to authoring, held by the door. */
export const GAME_MAX = {
  title: 60,
  premise: 400,
  look: 400,
  card: 600,
  happens: 600,
  choice: 80,
  line: 240,
  direction: 80,
  closedNote: 80,
  routes: 6,
  tests: 64,
  linesPerScreen: 12,
  choicesPerScreen: 6,
  variants: 3,
  screens: 2000,
  flags: 64,
  showLabel: 40,
  notice: 60,
  liveGoal: 240,
  liveFact: 240,
  liveFacts: 12,
  liveTurns: 8,
  bandWord: 24,
} as const;

/** How a shown flag is drawn (mechanics `counters`, or `trust` for an `about` flag). */
export const FLAG_SHOW_AS = ["lamps", "count", "word"] as const;
export type FlagShowAs = (typeof FLAG_SHOW_AS)[number];

export type { Cond, Expr, FlagValue } from "./gameExpr.ts";
// The heart and live-world shapes the game holds (spark dating-sim); their logic is ./gameHeart.ts and ./gameWorld.ts.
/** Who she is to the story's heart: what she wants, what she values and dislikes in the player, what she hides (each a
 *  live fact: a secret reaches the model only once its `revealWhen` holds, as on a live screen). */
export type RoleHeart = {
  readonly wants: string;
  readonly values: readonly string[];
  readonly dislikes: readonly string[];
  readonly secrets: readonly LiveFact[];
};

/** The ask beat: the engine takes the screen's choice `yes` when `yes` holds over the flags, else `no`. */
export type ScreenAsk = { readonly roleId: string; readonly yes: Expr };

/** The world every live scene is written in. */
export type GameWorld = { readonly tone: string; readonly limits: readonly string[] };

/** An authored screen the director routes to: its beat (1..8, in order) and how many live scenes may come before it. */
export type Landmark = { readonly beat: number; readonly withinScenes: number };


export type Flag = {
  readonly name: string;
  readonly type: FlagType;
  /** The value set of an `enum` flag; absent for bool and int. */
  readonly values?: readonly string[];
  readonly initial: FlagValue;
  /** Bounds of an `int` flag: min <= initial <= max, and `add` clamps into them. */
  readonly min?: number;
  readonly max?: number;
  /** Drawn for the player when mechanics `counters` is on (or `trust`, for an `about` flag). `up`/`down`: the notice
   *  when it rises or falls. */
  readonly show?: FlagShow;
  /** A role id: a trust flag (int, with min and max), drawn under that role's face when mechanics `trust` is on. */
  readonly about?: string;
  /** A heart value's id (mechanics `heart`, ./gameHeart.ts): with `about`, one of the courted role's hidden values. */
  readonly heart?: string;
};

export type FlagShow = { readonly label: string; readonly as: FlagShowAs; readonly up?: string; readonly down?: string };

/** A dice check on a choice (mechanics `checks`). Success is the choice's own `to`/`sets`; with checks off the choice is
 *  plain and always succeeds. `stat` is an int flag added to the roll. */
export type Check = {
  readonly stat?: string;
  readonly target: number;
  readonly fail: { readonly to: string; readonly sets?: readonly Assign[] };
};

/** One thing a live role knows. A `secret` reaches the model only while its `revealWhen` holds. */
export type LiveFact = { readonly text: string; readonly secret?: true; readonly revealWhen?: Expr };

/** A live moment (mechanics `live`): the player questions `roleId` in their own words; the outcomes are the screen's own
 *  choices. With live off, the choices simply show. */
export type ScreenLive = { readonly roleId: string; readonly goal: string; readonly turnsMax: number; readonly facts: readonly LiveFact[] };

export type Assign = { readonly flag: string; readonly op: AssignOp; readonly value: FlagValue };

export type Choice = {
  readonly id: string;
  readonly label: string;
  readonly to: string;
  /** Offered only when this holds. */
  readonly when?: Expr;
  /** What a closed choice looks like: shown locked (absent), or not shown. */
  readonly closed?: "hide" | "lock";
  /** Why it is locked, in the story's words. */
  readonly closedNote?: string;
  /** Gone once taken on this walk (read off the walk, so back undoes it). */
  readonly once?: true;
  readonly sets?: readonly Assign[];
  readonly check?: Check;
};

/** A way on that no one picks: the first whose condition holds is taken, on a press, when no choice is open. */
export type Route = {
  readonly id: string;
  readonly to: string;
  readonly when?: Expr;
  readonly sets?: readonly Assign[];
};

/** One recorded take of a line, in the speaking role's cast voice. */
export type Take = {
  readonly id: string;
  readonly blobSha: string;
  readonly voiceId: string;
  /** Characters billed for it. */
  readonly chars: number;
  readonly at: string;
  /** The words and direction it was spoken from (./gameText.ts lineHash); absent on a take made before E1. */
  readonly textHash?: string;
  /** The speech engine and settings it was spoken with: its cast's. Absent on a take made before WP-V (eleven_v3). */
  readonly model?: string;
  readonly settings?: VoiceSettings;
  /** A DRY run's silent stand-in: never counts as recorded. */
  readonly dry?: true;
};

export type Line = {
  readonly id: string;
  /** A role id, or NARRATOR. */
  readonly roleId: string;
  readonly text: string;
  /** An audio tag the speech engine performs, e.g. "whispering". */
  readonly direction?: string;
  readonly takes: readonly Take[];
  /** The take id played; absent = the newest. */
  readonly active?: string;
  /** Spoken only when this holds under the flags on arrival. */
  readonly when?: Expr;
  /** The speaker's portrait while it is up; absent = neutral. */
  readonly pose?: Pose;
  /** A Track id of kind `sfx`, played as it comes up. */
  readonly sfx?: string;
  readonly beat?: LineBeat;
};

export type ImageVariant = {
  readonly id: string;
  readonly blobSha: string;
  readonly prompt: string;
  /** What it was drawn against: `plate:<locationId>`, `sheet:<roleId>`. */
  readonly refs: readonly string[];
  readonly drift?: Drift;
  readonly at: string;
  /** (S3 WP-L4) The art style it was drawn in: the game's picked one at the ask. Absent: the game's own look (the
   *  picked concept's words), and every variant drawn before an art style could be picked. */
  readonly artId?: string;
};

export type ScreenImage = {
  readonly variants: readonly ImageVariant[];
  /** The picked variant's id. */
  readonly picked?: string;
};

export type Ending = { readonly kind: EndingKind; readonly name: string };

export type Screen = {
  /** `s-<n>`. */
  readonly id: string;
  readonly title: string;
  /** What happens on the screen: the picture's content and the moment. */
  readonly happens: string;
  readonly locationId: string;
  /** Roles on screen; the first two are the foreground, the ones whose sheets the draw carries. */
  readonly roleIds: readonly string[];
  readonly lines: readonly Line[];
  readonly choices: readonly Choice[];
  /** Present on an authored ending; a terminal without it is a defect. */
  readonly ending?: Ending;
  readonly image?: ScreenImage;
  /** Applied on arrival, after what led here and before the lines; the start screen included. */
  readonly sets?: readonly Assign[];
  /** Ways on when no choice is open, read in order. An unconditional last one is the guaranteed way out. */
  readonly next?: readonly Route[];
  /** Takes `choiceId` when the time runs out; counts from the choices appearing. */
  readonly timer?: { readonly seconds: number; readonly choiceId: string };
  readonly staging?: Staging;
  readonly live?: ScreenLive;
  /** An authored beat the live world's director routes to (mechanics `world`, ./gameWorld.ts). */
  readonly landmark?: Landmark;
  /** The ask beat (mechanics `heart`): its choices `yes` and `no`, the engine taking one by `ask.yes`. */
  readonly ask?: ScreenAsk;
};

export type ConceptRole = { readonly name: string; readonly card: string };

export type GameConcept = {
  readonly id: string;
  readonly title: string;
  readonly premise: string;
  /** The look in words: medium, palette, era, lens. */
  readonly look: string;
  readonly roles: readonly ConceptRole[];
  readonly picked?: true;
};

export type Role = {
  readonly id: string;
  readonly name: string;
  /** The identity block, restated in full on every draw (registry identity-split-from-state). */
  readonly card: string;
  /** The kernel character record, `chr:<key>`, once cast. */
  readonly characterId?: string;
  /** The ElevenLabs voice, once cast. */
  readonly voiceId?: string;
  /** What that voice is and the engine it was chosen on. Absent on a role cast before WP-V: designed, read on eleven_v3. */
  readonly voice?: VoiceFacts;
  /** The invariant sheet, once drawn (background). */
  readonly sheetSha?: string;
  /** One framed portrait per drawn pose. */
  readonly portraits?: readonly Portrait[];
  /** The voice is a DRY run's stand-in: the role is not cast. */
  readonly voiceDry?: true;
  /** What the courted role wants, values, dislikes and hides (mechanics `heart`, ./gameHeart.ts). */
  readonly heart?: RoleHeart;
};

/** Who reads the lines no role speaks. `voiceDry` as a role's: a DRY round's pick, so the narrator is not cast. */
export type NarratorCast = { readonly voiceId: string; readonly voice: VoiceFacts; readonly voiceDry?: true };

export type Portrait = { readonly pose: Pose; readonly blobSha: string; readonly at: string; readonly dry?: true };

export type Location = {
  readonly id: string;
  readonly name: string;
  readonly card: string;
  /** The empty plate, once drawn (background). */
  readonly plateSha?: string;
  /** What plays here unless the screen says otherwise: a Track id of kind `music`. */
  readonly music?: string;
  readonly weather?: Weather;
};

/** tiger C1: the most a pin's note holds, which is also the most its say holds. */
export const PIN_NOTE_MAX = 160;

/** A saved walk: the picks from the start, and what must hold where they end. */
export type GameTest = {
  readonly id: string;
  readonly name: string;
  /** Choice ids in order; a route between two of them is taken by itself. */
  readonly picks: readonly string[];
  readonly expect: {
    readonly screen?: string;
    readonly flags?: readonly Cond[];
    // tiger C1: a pin's expectations, judged where the walk ends: choices not offered there, choices offered, lines not spoken.
    readonly closed?: readonly string[];
    readonly open?: readonly string[];
    readonly unsaid?: readonly string[];
  };
  // tiger C1: indexes into `picks` of checked choices that failed (a Witness's `fails`), and a pin's note in the owner's words.
  readonly fails?: readonly number[];
  readonly note?: string;
};

// tiger L1: what the story promises, proved by the state search over every position (./gamePromise.ts). The agent proposes, the
// door takes a draft only if its `from` walk breaks it on the game as written, and keeping one is the owner's act.
export const PROMISE_MAX = { says: 160, promises: 32 } as const;
/** What a promise holds, in one of four closed forms. */
export type PromiseRule =
  /** At `screen` while `when` holds (absent: always): `choice` is not offered, `line` is not said, or with neither the screen is
   *  not reached. `otherwise: "open"` adds the other side of a repair: the choice IS offered there wherever `when` does not hold. */
  | { readonly kind: "never"; readonly screen: string; readonly choice?: string; readonly line?: string; readonly when?: Expr; readonly otherwise?: "open" }
  /** On one walk, `choice` is taken, `line` is said, or with neither the screen is reached, at most once. */
  | { readonly kind: "once"; readonly screen: string; readonly choice?: string; readonly line?: string }
  /** Wherever a walk arrives at `screen`, `when` holds. */
  | { readonly kind: "reaches"; readonly screen: string; readonly when: Expr }
  /** At `screen`, the two choices (absent: every two) never leave the same remembered state where both are open. */
  | { readonly kind: "matters"; readonly screen: string; readonly choices?: readonly [string, string] };
export type GamePromise = {
  readonly id: string;
  /** In the owner's words, as the agent drafted them or the owner kept them. */
  readonly says: string;
  readonly holds: PromiseRule;
  /** The walk that breaks it, as it was found or pinned: picks from the start and the failed rolls among them. */
  readonly from: { readonly picks: readonly string[]; readonly fails?: readonly number[] };
  /** The owner kept it; absent on a draft. */
  readonly kept?: true;
};

/** Three alternative continuations the agent proposed from one screen; the owner keeps one or more. */
export type BranchProposal = {
  readonly id: string;
  readonly from: string;
  readonly options: readonly (readonly Screen[])[];
  readonly kept?: readonly number[];
};

export type Game = {
  readonly slug: string;
  readonly title: string;
  readonly concepts: readonly GameConcept[];
  /** The entry screen; absent until the outline exists. */
  readonly start?: string;
  readonly flags: readonly Flag[];
  readonly roles: readonly Role[];
  readonly locations: readonly Location[];
  readonly screens: readonly Screen[];
  /** The narrator's cast; absent = the catalog's narration voice. */
  readonly narrator?: NarratorCast;
  readonly proposals?: readonly BranchProposal[];
  /** The HUD and art-style proposals, the owner's tuned HUDs and picks (./gameLook.ts, its door ./gameLook.schema.ts). */
  readonly look?: GameLook;
  readonly tracks?: readonly Track[];
  /** Deleted screen ids, kept by the store: a save may still name one, so the door refuses its reuse. */
  readonly retired?: readonly string[];
  readonly tests?: readonly GameTest[];
  // tiger L1
  readonly promises?: readonly GamePromise[];
  /** The mechanics switched on, each with its params (./gameMechanics.ts); absent = none. */
  readonly mechanics?: GameMechanics;
  /** The world live scenes are written in (mechanics `world`). */
  readonly world?: GameWorld;
  /** Present on a game another device owns, imported through the know-how projection (lib/knowhow/games.ts). */
  readonly readOnly?: { readonly owner: string; readonly ownerName?: string; readonly at: string };
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** A take someone spoke: a DRY run's silence is not one. */
export const isRecorded = (t: Pick<Take, "dry">): boolean => t.dry !== true;
/** A role with a real voice: a DRY run's stand-in voice is not a casting. */
export const isCast = (r: Pick<Role, "voiceId" | "voiceDry">): boolean => r.voiceId !== undefined && r.voiceDry !== true;

const pickedVariant = (s: Screen): boolean => s.image?.picked !== undefined;
const voiced = (g: Game, s: Screen): boolean =>
  s.lines.every((l) => l.takes.some(isRecorded) || (l.roleId !== NARRATOR && !g.roles.some((r) => r.id === l.roleId)));

/**
 * The stage a game is at, read off what it holds: the first gap names it. `playable` = every screen has a picked
 * picture, every role a voice and every line a take; a DRY run's stand-in voice or take is still the gap.
 */
export function gameStageOf(g: Game): GameStage {
  if (!g.concepts.some((c) => c.picked === true)) return "concepts";
  if (g.start === undefined || g.screens.length === 0) return "outline";
  if (g.screens.some((s) => s.happens.length === 0)) return "screens";
  if (!g.screens.every(pickedVariant)) return "art";
  if (!g.roles.every(isCast)) return "cast";
  if (!g.screens.every((s) => voiced(g, s))) return "lines";
  return "playable";
}

// THE RELAY'S WIRE IDS (lib/games/relay.ts, after lib/yue2/labRelay.ts). Subject `{kind: GAMES_SESSION_KIND, id: slug}`.
export const GAMES_SAY_EVENT = "games.say" as const;
export const GAMES_TURN_EVENT = "games.turn" as const;
export const GAMES_SESSION_KIND = "game" as const;
export const gamesSayKey = (turnId: string): string => `games-say:${turnId}`;
export const gamesTurnKey = (turnId: string): string => `games-turn:${turnId}`;
