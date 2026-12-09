// THE STAGING DESK'S ROWS, pure (spark game-engine WP-E): every field of a screen's staging, its location's and its lines', each
// with the values it takes, the one in force, and whose it is. Music and weather come from the screen, else its location
// (@gt/domain/gameStaging), and the row says which. And the owner's changes drawn before the server has answered them.
import { NARRATOR, type Game, type Line, type Screen } from "@gt/domain/game";
import { spotKey, stagedAt, withStaged, type StagingSpot } from "@gt/domain/gameOwned";
import { ENTERS, LINE_BEATS, MOODS, MOTIONS, NO_MUSIC, POSES, WEATHERS, type TrackKind } from "@gt/domain/gameStaging";

export type Option = { readonly value: string; readonly label: string };
export type Row = {
  readonly key: string;
  readonly spot: StagingSpot;
  readonly label: string;
  /** Numbered from 1 on the desk. */
  readonly options: readonly Option[];
  /** What having no value of its own comes to, as the desk's 0; absent where one of the options says the same. */
  readonly none?: string;
  /** The value in force among the options, and where it comes from. */
  readonly value?: string;
  readonly from: "own" | "location" | "none";
  readonly owned: boolean;
};

const plain = (xs: readonly string[]): readonly Option[] => xs.map((x) => ({ value: x, label: x }));

function tracks(g: Game, kind: TrackKind, named: string | undefined): readonly Option[] {
  const held = (g.tracks ?? []).filter((t) => t.kind === kind).map((t) => ({ value: t.id, label: t.name }));
  // A name the game does not carry plays as silence: it is shown, not passed over.
  return named === undefined || named === NO_MUSIC || held.some((o) => o.value === named) ? held : [...held, { value: named, label: `${named}, not a ${kind} track` }];
}

type Shape = { readonly label: string; readonly options: readonly Option[]; readonly none?: string; readonly inherited?: string; readonly fallback?: string };

function row(g: Game, owned: ReadonlySet<string>, spot: StagingSpot, s: Shape): Row {
  const key = spotKey(spot);
  const own = stagedAt(g, spot);
  const value = own ?? s.inherited ?? s.fallback;
  return {
    key,
    spot,
    label: s.label,
    options: s.options,
    ...(s.none === undefined ? {} : { none: s.none }),
    ...(value === undefined ? {} : { value }),
    from: own !== undefined ? "own" : s.inherited !== undefined ? "location" : "none",
    owned: owned.has(key),
  };
}

const trackName = (g: Game, id: string | undefined): string => (id === undefined ? "silence" : (g.tracks?.find((t) => t.id === id)?.name ?? id));

export function screenRows(g: Game, s: Screen, owned: ReadonlySet<string>): readonly Row[] {
  const place = g.locations.find((l) => l.id === s.locationId);
  const at = (field: Extract<StagingSpot, { on: "screen" }>["field"], shape: Shape): Row => row(g, owned, { on: "screen", id: s.id, field }, shape);
  return [
    at("enter", { label: "way in", options: plain(ENTERS), fallback: "cut" }),
    at("motion", { label: "camera", options: plain(MOTIONS), fallback: "still" }),
    at("mood", { label: "mood", options: plain(MOODS), fallback: "none" }),
    at("weather", { label: "weather", options: plain(WEATHERS), none: `location's: ${place?.weather ?? "none"}`, ...(place?.weather === undefined ? {} : { inherited: place.weather }) }),
    at("music", { label: "music", options: [{ value: NO_MUSIC, label: "silence" }, ...tracks(g, "music", s.staging?.music)], none: `location's: ${trackName(g, place?.music)}`, ...(place?.music === undefined ? {} : { inherited: place.music }) }),
    at("sfx", { label: "sound", options: tracks(g, "sfx", s.staging?.sfx), none: "none" }),
  ];
}

export function placeRows(g: Game, locationId: string, owned: ReadonlySet<string>): readonly Row[] {
  const place = g.locations.find((l) => l.id === locationId);
  if (place === undefined) return [];
  return [
    row(g, owned, { on: "location", id: place.id, field: "weather" }, { label: "weather", options: plain(WEATHERS), fallback: "none" }),
    row(g, owned, { on: "location", id: place.id, field: "music" }, { label: "music", options: tracks(g, "music", place.music), none: "silence" }),
  ];
}

export function lineRows(g: Game, s: Screen, l: Line, owned: ReadonlySet<string>): readonly Row[] {
  const at = (field: Extract<StagingSpot, { on: "line" }>["field"], shape: Shape): Row => row(g, owned, { on: "line", screenId: s.id, id: l.id, field }, shape);
  const sounds = tracks(g, "sfx", l.sfx);
  return [
    ...(l.roleId === NARRATOR ? [] : [at("pose", { label: "pose", options: plain(POSES), fallback: "neutral" })]),
    at("beat", { label: "effect", options: plain(LINE_BEATS), none: "none" }),
    // Said once, on the screen's own row: a game with no sound has no choice to offer on every line.
    ...(sounds.length === 0 ? [] : [at("sfx", { label: "sound", options: sounds, none: "none" })]),
  ];
}

/** What a screen has of its own, short: the mark under its picture on the act's strip. */
export function stagedWords(g: Game, s: Screen): readonly string[] {
  const t = s.staging;
  return [t?.enter, t?.motion, t?.mood, t?.weather, ...(t?.music === undefined ? [] : [t.music === NO_MUSIC ? "silence" : trackName(g, t.music)]), ...(t?.sfx === undefined ? [] : [trackName(g, t.sfx)])].filter((x): x is string => x !== undefined);
}

/* ── the owner's changes before the server's answer ──────────────────────── */

/** One press: the value, or only the mark lifted; `until` is the stamp of the game that holds it, once written. */
export type Pending = { readonly n: number; readonly spot: StagingSpot; readonly value?: string | null; readonly until?: string };

/** The presses a read at `updatedAt` does not show yet. Stamps are ISO, so they compare as text. */
export const unsettled = (ps: readonly Pending[], updatedAt: string): readonly Pending[] => ps.filter((p) => p.until === undefined || p.until > updatedAt);

/** The game and the owner's marks with the presses over them, in order. */
export function overlaid(game: Game, owned: readonly string[], ps: readonly Pending[]): { readonly game: Game; readonly owned: ReadonlySet<string> } {
  const marks = new Set(owned);
  let g = game;
  for (const p of ps) {
    if (p.value === undefined) marks.delete(spotKey(p.spot));
    else {
      marks.add(spotKey(p.spot));
      g = withStaged(g, p.spot, p.value ?? undefined);
    }
  }
  return { game: g, owned: marks };
}

/** The order the desk walks: act by act, each in the story's order. */
export const deskOrder = (depthOrder: readonly string[], actOf: (id: string) => number): readonly string[] => depthOrder.map((id, i) => ({ id, i })).sort((a, b) => actOf(a.id) - actOf(b.id) || a.i - b.i).map((x) => x.id);
