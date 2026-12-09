import type { Assign, Expr, Flag, LiveFact } from "./game.ts";
import { holds, type FlagState } from "./gameExpr.ts";

// HER OWN REASONS (spark dating-sim WP-0, 2026-12-09). The `heart` mechanic: a role the player is courting keeps a few
// bounded hidden values (interest, comfort, curiosity...) that the engine owns. A value is an int FLAG with `about` = the
// role and `heart` = the value's id, min 0 and max the value's `max`, never `show`n: the player feels it (her pose, the
// light, her reactions, one mood word), never reads a number.
//
// THE MODEL NEVER WRITES A FLAG. A live answer may carry `moves` (a value, a delta, a why); the engine caps them per talk
// (`capMoves`: at most HEART_MAX.moveStep either way per value per scene - the anti-vending rule, registry
// ally-bond-and-found-family-systems/bond-pays-in-play-not-vending) and applies them to the step that leaves the screen as
// `Step.via.moves` (./gamePlay.ts `choose`). The ask is the engine's too: `Screen.ask.yes` over the flags decides
// yes or no; the model only words her answer and her reason.
//
// Pure, no zod: the player imports it. Doors: ./game.schema.ts (role heart, ask) and ./gameMechanics.schema.ts (values).

export const HEART_VALUE_RE = /^[a-z][a-z0-9-]{0,19}$/;

export const HEART_MAX = {
  values: 4,
  name: 24,
  valueMaxMin: 3,
  valueMaxMax: 10,
  /** How far one talk may move one value, either way. */
  moveStep: 2,
  why: 120,
  wants: 200,
  item: 80,
  items: 6,
  secrets: 6,
  suggestion: 120,
} as const;

/** One hidden value the courted role keeps. */
export type HeartValue = { readonly id: string; readonly name: string; readonly max: number };

export const DEFAULT_HEART_VALUES: readonly HeartValue[] = [
  { id: "interest", name: "Interest", max: 6 },
  { id: "comfort", name: "Comfort", max: 6 },
  { id: "curiosity", name: "Curiosity", max: 6 },
];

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
export const ASK_CHOICES = { yes: "yes", no: "no" } as const;

/** One proposed move of a hidden value, from a live answer. */
export type HeartMove = { readonly value: string; readonly delta: number; readonly why: string };

/** The three tones of the player's suggested lines. */
export const TONES = ["bold", "warm", "playful"] as const;
export type Tone = (typeof TONES)[number];
export type Suggestion = { readonly tone: Tone; readonly text: string };

/** The flag name a value of a role is kept in. */
export const heartFlagName = (roleId: string, valueId: string): string => `heart-${roleId}-${valueId}`;

/** The heart flags of `roleId`: int flags with `about` the role and `heart` set. */
export function heartFlagsOf(flags: readonly Flag[], roleId: string): readonly Flag[] {
  return flags.filter((f) => f.about === roleId && f.heart !== undefined && f.type === "int");
}

/**
 * A talk's moves as the engine admits them: unknown values dropped, deltas rounded and summed per value, each sum held to
 * +-`step`, zero sums dropped; the first `why` of a value is kept. Order follows `values`.
 */
export function capMoves(moves: readonly HeartMove[], values: readonly HeartValue[], step: number = HEART_MAX.moveStep): readonly HeartMove[] {
  void moves;
  void values;
  void step;
  return []; // WP-A
}

/** Admitted moves as the assignments the leaving step applies (an `add` per value on its heart flag). */
export function movesToSets(moves: readonly HeartMove[], roleId: string): readonly Assign[] {
  return moves.map((m) => ({ flag: heartFlagName(roleId, m.value), op: "add", value: m.delta }));
}

/** How warm she is, 0..1: the mean of her heart flags as a share of their max. 0 with none. */
export function warmthOf(flags: readonly Flag[], roleId: string, state: FlagState): number {
  void flags;
  void roleId;
  void state;
  return 0; // WP-A
}

export const FEELINGS = ["cold", "guarded", "curious", "warming", "won over"] as const;
export type Feeling = (typeof FEELINGS)[number];

/** Warmth as one word: the only way a hidden value reaches the screen in words. */
export function feelingOf(warmth: number): Feeling {
  if (warmth < 0.2) return "cold";
  if (warmth < 0.4) return "guarded";
  if (warmth < 0.6) return "curious";
  if (warmth < 0.85) return "warming";
  return "won over";
}

/** The ask's verdict under the flags now. */
export const askVerdict = (ask: ScreenAsk, state: FlagState): boolean => holds(ask.yes, state);
