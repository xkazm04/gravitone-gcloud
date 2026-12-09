import type { Flag, FlagShowAs } from "@gt/domain/game";
import type { FlagState, FlagValue } from "@gt/domain/gameExpr";
import type { GameMechanics } from "@gt/domain/gameMechanics";
import { portraitFor } from "@gt/domain/gamePortrait";
import type { Prefs } from "@gt/domain/gameSave";
import type { Pose } from "@gt/domain/gameStaging";

import type { PlayerGame } from "../game.ts";
import { HUD_SAY, meterWord, movedWord } from "../words.ts";

// WHAT THE STORY COUNTS, AS THE PLAYER SEES IT (spark game-mechanics WP-2, ideas 1 and 3), pure: a shown flag as lamps, a count
// or a word; a trust flag under its role's face; and the one-line notice when a choice moved one. Display reads flags and
// never adds state. A flag the author did not show stays a secret, and a mechanic switched off draws nothing.

/** The mechanics switched on; absent = none, and nothing of the HUD is drawn. */
export const mechanicsOf = (g: PlayerGame): GameMechanics | undefined => g.mechanics;

export type Meter = {
  readonly flag: string;
  readonly label: string;
  readonly as: FlagShowAs;
  /** Lamps lit and lamps in all, for `lamps`. */
  readonly lit: number;
  readonly of: number;
  /** What it stands at, in a word or a figure. */
  readonly value: string;
  /** What a screen reader says. */
  readonly name: string;
};

/** Lamps are coarse on purpose: a long scale is cut to this many, so a story is not read as a sum. */
const LAMPS_MAX = 10;

const valueWord = (g: PlayerGame, v: FlagValue | undefined): string =>
  v === undefined ? "" : typeof v === "boolean" ? (v ? HUD_SAY.yes : HUD_SAY.no) : typeof v === "number" ? String(v) : (g.roles.find((r) => r.id === v)?.name ?? v);

/** One shown flag where the play stands. */
export function meterOf(g: PlayerGame, f: Flag & { readonly show: NonNullable<Flag["show"]> }, v: FlagValue | undefined): Meter {
  const { label, as } = f.show;
  const value = valueWord(g, v);
  if (as !== "lamps" || typeof v !== "number") return { flag: f.name, label, as, lit: 0, of: 0, value, name: meterWord(label, value) };
  const min = f.min ?? 0;
  const span = Math.max(1, (f.max ?? Math.max(min + 5, v)) - min);
  const of = Math.min(span, LAMPS_MAX);
  const lit = Math.round((Math.min(span, Math.max(0, v - min)) / span) * of);
  return { flag: f.name, label, as, lit, of, value, name: meterWord(label, String(lit), of) };
}

const isShown = (f: Flag): f is Flag & { readonly show: NonNullable<Flag["show"]> } => f.show !== undefined;

/** The counters of the pause menu: every shown flag that is no role's trust, while counters is on. */
export function countersOf(g: PlayerGame, flags: FlagState | undefined): readonly Meter[] {
  if (mechanicsOf(g)?.counters === undefined || flags === undefined) return [];
  return g.flags.filter(isShown).flatMap((f) => (f.about === undefined ? [meterOf(g, f, flags[f.name])] : []));
}

export type Face = { readonly roleId: string; readonly name: string; readonly portrait?: string; readonly meter: Meter };

/** The face follows the standing: warm high, guarded low, where the role was drawn so. */
const poseOf = (m: Meter): Pose => (m.of === 0 ? "neutral" : m.lit / m.of >= 2 / 3 ? "glad" : m.lit / m.of < 1 / 3 ? "sad" : "neutral");

/** Each role a trust flag is about, with its face and its lamps, while trust is on. A trust flag with no label of its own
 *  is drawn as lamps under the role's name. */
export function trustOf(g: PlayerGame, flags: FlagState | undefined): readonly Face[] {
  if (mechanicsOf(g)?.trust === undefined || flags === undefined) return [];
  return g.flags.flatMap((f): readonly Face[] => {
    const role = f.about === undefined ? undefined : g.roles.find((r) => r.id === f.about);
    if (role === undefined) return [];
    const meter = meterOf(g, { ...f, show: f.show ?? { label: role.name, as: "lamps" } }, flags[f.name]);
    const portrait = portraitFor(role, poseOf(meter))?.blobSha;
    return [{ roleId: role.id, name: role.name, ...(portrait === undefined ? {} : { portrait }), meter }];
  });
}

/** The notices of one move: a line per shown flag it changed, in the flag's own words else the engine's. Trust flags follow
 *  trust's switch, the rest counters'; the player's own switch silences both. */
export function noticesOf(g: PlayerGame, from: FlagState | undefined, to: FlagState, prefs: Pick<Prefs, "notices">): readonly string[] {
  const m = mechanicsOf(g);
  if (from === undefined || prefs.notices === false) return [];
  return g.flags.filter(isShown).flatMap((f): readonly string[] => {
    const on = f.about === undefined ? m?.counters?.notices : m?.trust?.notices;
    const was = from[f.name];
    const now = to[f.name];
    if (on !== true || was === now || now === undefined) return [];
    if (typeof was === "number" && typeof now === "number") return [now > was ? (f.show.up ?? movedWord(f.show.label, true)) : (f.show.down ?? movedWord(f.show.label, false))];
    return [meterWord(f.show.label, valueWord(g, now))];
  });
}
