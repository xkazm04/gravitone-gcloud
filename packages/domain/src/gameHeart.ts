import type { Assign, Flag, ScreenAsk } from "./game.ts";
import type { HeartValue } from "./gameMechanics.ts";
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
  /** A value's meaning (HeartValue.what). */
  what: 120,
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

// Declared beside the mechanics registry (./gameMechanics.ts) and the game (./game.ts), so neither imports this file.
export { DEFAULT_HEART_VALUES, type HeartValue } from "./gameMechanics.ts";

export type { RoleHeart, ScreenAsk } from "./game.ts";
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
  const sums = new Map<string, { delta: number; why: string }>();
  const known = new Set(values.map((v) => v.id));
  for (const m of moves) {
    const delta = Math.round(m.delta);
    if (!known.has(m.value) || !Number.isFinite(delta)) continue;
    const held = sums.get(m.value);
    if (held === undefined) sums.set(m.value, { delta, why: m.why });
    else held.delta += delta;
  }
  return values.flatMap((v) => {
    const held = sums.get(v.id);
    const delta = held === undefined ? 0 : Math.max(-step, Math.min(step, held.delta));
    return held === undefined || delta === 0 ? [] : [{ value: v.id, delta, why: held.why }];
  });
}

/** Admitted moves as the assignments the leaving step applies (an `add` per value on its heart flag). */
export function movesToSets(moves: readonly HeartMove[], roleId: string): readonly Assign[] {
  return moves.map((m) => ({ flag: heartFlagName(roleId, m.value), op: "add", value: m.delta }));
}

/** How warm she is, 0..1: the mean of her heart flags as a share of their max. 0 with none. */
export function warmthOf(flags: readonly Flag[], roleId: string, state: FlagState): number {
  const mine = heartFlagsOf(flags, roleId);
  if (mine.length === 0) return 0;
  let sum = 0;
  for (const f of mine) {
    const v = state[f.name];
    const max = f.max !== undefined && f.max > 0 ? f.max : 1;
    sum += typeof v === "number" ? Math.max(0, Math.min(1, v / max)) : 0;
  }
  return sum / mine.length;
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
