import type { Game, Line, Location, Screen } from "./game.ts";
import { holdPen, penOf } from "./gamePen.ts";
import type { Staging } from "./gameStaging.ts";

// WHAT THE OWNER STAGED STAYS THE OWNER'S (spark game-engine WP-E). Staging is shared: the agent writes it and the owner changes
// it. A MARK names one field the owner decided - `screen/s-4/mood`, `line/s-4/l-2/pose`, `location/docks/music` - and from then on
// no other writer moves that field, whether it sends another value, leaves it out or clears it. The fields beside it stay
// the agent's. Clearing a field is a decision too, so a mark may stand on a field that holds nothing.
//
// Pure: lib/games/store.ts keeps the marks beside the game and applies `holdOwned` in every write, under the game's lock.

export const STAGING_FIELDS = ["enter", "motion", "mood", "weather", "music", "sfx"] as const satisfies readonly (keyof Staging)[];
export type StagingField = (typeof STAGING_FIELDS)[number];
export const LINE_STAGING_FIELDS = ["pose", "beat", "sfx"] as const satisfies readonly (keyof Line)[];
export type LineStagingField = (typeof LINE_STAGING_FIELDS)[number];
export const PLACE_FIELDS = ["music", "weather"] as const satisfies readonly (keyof Location)[];
export type PlaceField = (typeof PLACE_FIELDS)[number];

/** One field of the staging, by where it is. */
export type StagingSpot =
  | { readonly on: "screen"; readonly id: string; readonly field: StagingField }
  | { readonly on: "line"; readonly screenId: string; readonly id: string; readonly field: LineStagingField }
  | { readonly on: "location"; readonly id: string; readonly field: PlaceField };

export const spotKey = (p: StagingSpot): string => (p.on === "line" ? `line/${p.screenId}/${p.id}/${p.field}` : `${p.on}/${p.id}/${p.field}`);

/** An id holds no slash (./game.schema.ts), so a key reads back one way. */
export function spotOf(key: string): StagingSpot | undefined {
  const [on, a = "", b = "", c = "", ...rest] = key.split("/");
  if (rest.length > 0) return undefined;
  const one = <T extends string>(xs: readonly T[], x: string): T | undefined => xs.find((y) => y === x);
  if (on === "line") {
    const field = one(LINE_STAGING_FIELDS, c);
    return field === undefined || a === "" || b === "" ? undefined : { on, screenId: a, id: b, field };
  }
  if (a === "" || c !== "") return undefined;
  if (on === "screen") {
    const field = one(STAGING_FIELDS, b);
    return field === undefined ? undefined : { on, id: a, field };
  }
  const field = one(PLACE_FIELDS, b);
  return on !== "location" || field === undefined ? undefined : { on, id: a, field };
}

/** A key owned.json may hold: a staging field, or the owner's pen on words and ways (./gamePen.ts). */
export const isOwnedKey = (key: string): boolean => spotOf(key) !== undefined || penOf(key) !== undefined;

type Staged = Pick<Game, "screens" | "locations">;

const screenAt = (g: Staged, id: string): Screen | undefined => g.screens.find((s) => s.id === id);
const lineAt = (g: Staged, p: { readonly screenId: string; readonly id: string }): Line | undefined => screenAt(g, p.screenId)?.lines.find((l) => l.id === p.id);

/** Whether the game still has the screen, line or location. */
export function hasSpot(g: Staged, p: StagingSpot): boolean {
  if (p.on === "screen") return screenAt(g, p.id) !== undefined;
  return p.on === "line" ? lineAt(g, p) !== undefined : g.locations.some((l) => l.id === p.id);
}

/** What a field holds; undefined = nothing of its own. */
export function stagedAt(g: Staged, p: StagingSpot): string | undefined {
  if (p.on === "screen") return screenAt(g, p.id)?.staging?.[p.field];
  return p.on === "line" ? lineAt(g, p)?.[p.field] : g.locations.find((l) => l.id === p.id)?.[p.field];
}

/** `x` with one key set, or gone when there is no value: an absent value is an omitted key. */
function put<T extends object>(x: T, key: keyof T & string, value: string | undefined): T {
  const next = Object.fromEntries(Object.entries(x).filter(([k]) => k !== key));
  return (value === undefined ? next : { ...next, [key]: value }) as T;
}

const staged = (s: Screen, field: StagingField, value: string | undefined): Screen => {
  const staging = put<Staging>(s.staging ?? {}, field, value);
  const { staging: _s, ...bare } = s;
  return Object.keys(staging).length === 0 ? bare : { ...bare, staging };
};

/** The game with one field set or cleared. Whether the value is one the field takes is the door's to say. */
export function withStaged<G extends Staged>(g: G, p: StagingSpot, value: string | undefined): G {
  if (p.on === "location") return { ...g, locations: g.locations.map((l) => (l.id === p.id ? put(l, p.field, value) : l)) };
  if (p.on === "screen") return { ...g, screens: g.screens.map((s) => (s.id === p.id ? staged(s, p.field, value) : s)) };
  return { ...g, screens: g.screens.map((s) => (s.id === p.screenId ? { ...s, lines: s.lines.map((l) => (l.id === p.id ? put(l, p.field, value) : l)) } : s)) };
}

export type HeldOver = {
  readonly game: Game;
  /** The marks that still name something. */
  readonly marks: readonly string[];
  /** The marked fields this write would have moved, put back. */
  readonly back: readonly string[];
};

/**
 * The next game with every marked field as it was. A mark goes with its screen, line or location; a pose also goes when
 * its line is given to another speaker, whose face it never was. A pen mark (./gamePen.ts) also puts back a line or way the
 * write left out, and keeps out one the owner dropped.
 */
export function holdOwned(was: Game, next: Game, marks: readonly string[]): HeldOver {
  let game = next;
  const kept: string[] = [];
  const back: string[] = [];
  for (const key of marks) {
    const pen = penOf(key);
    if (pen !== undefined) {
      const h = holdPen(was, next, game, pen);
      game = h.game;
      if (h.keep) kept.push(key);
      if (h.back) back.push(key);
      continue;
    }
    const p = spotOf(key);
    if (p === undefined || !hasSpot(was, p) || !hasSpot(game, p)) continue;
    if (p.on === "line" && p.field === "pose" && lineAt(was, p)?.roleId !== lineAt(game, p)?.roleId) continue;
    kept.push(key);
    const value = stagedAt(was, p);
    if (stagedAt(game, p) === value) continue;
    game = withStaged(game, p, value);
    back.push(key);
  }
  return { game, marks: kept, back };
}
