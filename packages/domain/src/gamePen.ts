import type { Choice, Line, Screen } from "./game.ts";

// THE OWNER'S PEN ON WORDS AND WAYS (tiger C4, beside ./gameOwned.ts's staging marks). A line's words, direction or condition,
// and any field of a way on (a choice), the owner set in the room: no later writer moves it, as no writer moves staging the
// owner decided. The agent writes the rest of the screen around it and hears `keptForOwner`.
//
// Two things a staging mark never needed. A line or way the owner wrote is put back whole when a write leaves it out: a
// rewrite from an older read does not know it exists, and dropping it would be the silent loss this module is for. And a way
// the owner dropped carries a `dropped` mark, so the same stale rewrite does not bring it back. Either lasts until the owner
// hands the mark back. A screen that goes takes its marks with it, as staging's do.
//
// Keys: `line/<screen>/<line>/text|direction|when` and `way/<screen>/<way>/<field>|dropped`. Ids hold no slash, so a key reads
// back one way, and `line/../when` never collides with a staging field (pose, beat, sfx).

export const LINE_PEN_FIELDS = ["text", "direction", "when"] as const satisfies readonly (keyof Line)[];
export type LinePenField = (typeof LINE_PEN_FIELDS)[number];
export const WAY_FIELDS = ["label", "to", "when", "sets", "once", "closed", "closedNote"] as const satisfies readonly (keyof Choice)[];
export type WayField = (typeof WAY_FIELDS)[number];
export const DROPPED = "dropped";

export type PenSpot =
  | { readonly on: "line"; readonly screenId: string; readonly id: string; readonly field: LinePenField }
  | { readonly on: "way"; readonly screenId: string; readonly id: string; readonly field: WayField | typeof DROPPED };

export const penKey = (p: PenSpot): string => `${p.on}/${p.screenId}/${p.id}/${p.field}`;

export function penOf(key: string): PenSpot | undefined {
  const [on, screenId = "", id = "", field = "", ...rest] = key.split("/");
  if (rest.length > 0 || screenId === "" || id === "") return undefined;
  if (on === "line") {
    const f = LINE_PEN_FIELDS.find((x) => x === field);
    return f === undefined ? undefined : { on, screenId, id, field: f };
  }
  if (on !== "way") return undefined;
  const f = field === DROPPED ? DROPPED : WAY_FIELDS.find((x) => x === field);
  return f === undefined ? undefined : { on, screenId, id, field: f };
}

/** Every mark a way can carry, for the act that drops it (they go with it) and the hand-back of a whole way. */
export const wayKeys = (screenId: string, id: string): readonly string[] => [...WAY_FIELDS, DROPPED].map((field) => `way/${screenId}/${id}/${field}`);

/* ── the hold ─────────────────────────────────────────────────────────────── */

type Item = { readonly id: string };
type Screens = { readonly screens: readonly Screen[] };

/** Values compared as data: the agent's `{op, flag, value}` is the owner's `{flag, op, value}`. */
function canon(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(canon);
  if (x !== null && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(Reflect.get(x, k))]));
  return x;
}
export const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

const itemsOf = (s: Screen, on: PenSpot["on"]): readonly Item[] => (on === "line" ? s.lines : s.choices);
const withItems = (s: Screen, on: PenSpot["on"], items: readonly Item[]): Screen => (on === "line" ? { ...s, lines: items as readonly Line[] } : { ...s, choices: items as readonly Choice[] });

/** `items` with `x` back where it stood: after the nearest one before it that is still there, else first. */
function putBack(items: readonly Item[], x: Item, was: readonly Item[]): readonly Item[] {
  const before = was.slice(0, was.findIndex((y) => y.id === x.id)).reverse();
  const after = before.find((y) => items.some((z) => z.id === y.id));
  const at = after === undefined ? 0 : items.findIndex((z) => z.id === after.id) + 1;
  return [...items.slice(0, at), x, ...items.slice(at)];
}

/** One field set to what it held: an absent value an omitted key. */
function withField(x: Item, field: string, value: unknown): Item {
  const rest = Object.fromEntries(Object.entries(x).filter(([k]) => k !== field));
  return (value === undefined ? rest : { ...rest, [field]: value }) as Item;
}

export type PenHeld<G> = { readonly game: G; readonly keep: boolean; readonly back: boolean };

/**
 * One pen mark over a write: `was` the game as stored, `next` what the writer sent, `game` the write as the marks before this
 * one left it. The mark is kept while its screen is in both and its line or way stands in `was` (or, for `dropped`, does not);
 * `back` says the writer would have moved it.
 */
export function holdPen<G extends Screens>(was: Screens, next: Screens, game: G, p: PenSpot): PenHeld<G> {
  const ws = was.screens.find((s) => s.id === p.screenId);
  const gs = game.screens.find((s) => s.id === p.screenId);
  if (ws === undefined || gs === undefined) return { game, keep: false, back: false };
  const put = (s: Screen): G => ({ ...game, screens: game.screens.map((x) => (x.id === s.id ? s : x)) });
  const items = itemsOf(gs, p.on);
  if (p.field === DROPPED) {
    if (itemsOf(ws, p.on).some((x) => x.id === p.id)) return { game, keep: false, back: false };
    return items.some((x) => x.id === p.id) ? { game: put(withItems(gs, p.on, items.filter((x) => x.id !== p.id))), keep: true, back: true } : { game, keep: true, back: false };
  }
  const held = itemsOf(ws, p.on).find((x) => x.id === p.id);
  if (held === undefined) return { game, keep: false, back: false };
  const sent = next.screens.find((s) => s.id === p.screenId);
  const left = sent !== undefined && !itemsOf(sent, p.on).some((x) => x.id === p.id);
  const now = items.find((x) => x.id === p.id);
  if (now === undefined) return { game: put(withItems(gs, p.on, putBack(items, held, itemsOf(ws, p.on)))), keep: true, back: true };
  const value = Reflect.get(held, p.field);
  if (sameValue(Reflect.get(now, p.field), value)) return { game, keep: true, back: left };
  return { game: put(withItems(gs, p.on, items.map((x) => (x.id === p.id ? withField(x, p.field, value) : x)))), keep: true, back: true };
}
