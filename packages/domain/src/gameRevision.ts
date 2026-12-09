import type { Game, Screen } from "./game.ts";

// A GAME'S REVISIONS (tiger games-making C2): what one write changed, kept as the BEFORE-IMAGE of only what differs - per
// screen the fields that moved (a screen added, or a screen removed whole), per top-level key the value it had (a list of
// ids or names item by item). The after-image is the next revision's before, or the game as it is, so a row is the size
// of the change and not of the game: on The Lantern Quarter the story fix is two screens edited and two added, a staging
// act one screen's `staging`, where the game is 1.2 MB.
//
// Pure: the store (lib/games/history.ts) appends a row under the game's lock, and reads them back for the Revisions view
// and for a revert. `undoRow` puts one row's before-images back onto a game; the store's revert (./gameRevert.ts) decides
// which of them it may.

export const REV_KINDS = ["owner", "agent", "job", "import"] as const;
export type RevKind = (typeof REV_KINDS)[number];
/** Who wrote: the owner's act, the agent's op, a job's landing, a file brought in; `act` names which. */
export type RevBy = { readonly kind: RevKind; readonly act: string };

/** A screen as the write found it: absent (it was added), whole (it was removed, from position `at`), or the fields that
 *  moved, with the ones that were absent before named in `gone`. */
export type ScreenWas =
  | { readonly id: string; readonly add: true }
  | { readonly id: string; readonly del: Screen; readonly at: number }
  | { readonly id: string; readonly was: Readonly<Record<string, unknown>>; readonly gone?: readonly string[] };

/** A list item by its id (or a flag by its name) as the write found it; `was` omitted: it was not there. */
export type ItemWas = { readonly id: string; readonly was?: unknown };
/** A top-level key as the write found it: the whole value (omitted: the key was absent), or a list item by item with the
 *  ids in their order before (`by: "name"` for a list keyed by name). */
export type KeyWas = { readonly k: string; readonly was?: unknown } | { readonly k: string; readonly items: readonly ItemWas[]; readonly order: readonly string[]; readonly by?: "name" };

export type Revision = {
  /** The row's number, one more than the last; a folded snapshot keeps its first row's. */
  readonly n: number;
  /** The `updatedAt` the write stamped, and the one it found. */
  readonly at: string;
  readonly from: string;
  readonly by?: RevBy;
  readonly screens: readonly ScreenWas[];
  readonly keys: readonly KeyWas[];
  /** The validator's findings on the game as found and as written. */
  readonly findings: { readonly before: number; readonly after: number };
  /** The owner's marks (lib/games/owned.ts) the write added and dropped: a revert drops and restores them, so a field it
   *  puts back is the owner's exactly when it was before. */
  readonly own?: { readonly added?: readonly string[]; readonly dropped?: readonly string[] };
  /** The game's first row: it came into this store here, and there is nothing before it to put back. */
  readonly created?: true;
  /** A snapshot of this many oldest rows, folded by the cap. */
  readonly folded?: number;
};

/** Keys a row never carries: the stamps and the store's own lists. A removed screen's id stays retired. */
const NOT_KEYS = new Set(["slug", "createdAt", "updatedAt", "screens", "retired"]);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
type Obj = Readonly<Record<string, unknown>>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);

/** The field a list is keyed by, when every item is an object with a distinct string id (or name). */
function keyOf(xs: unknown): "id" | "name" | undefined {
  if (!Array.isArray(xs)) return undefined;
  for (const k of ["id", "name"] as const) {
    const ids = xs.map((x) => (isObj(x) && typeof x[k] === "string" ? x[k] : undefined));
    if (ids.every((x) => x !== undefined) && new Set(ids).size === ids.length) return k;
  }
  return undefined;
}
const idOf = (x: unknown, k: "id" | "name"): string => (isObj(x) ? String(x[k]) : "");

function keyWas(k: string, a: unknown, b: unknown): KeyWas {
  const ka = keyOf(a);
  const kb = keyOf(b);
  if (ka === undefined || kb === undefined || (ka !== kb && (a as unknown[]).length > 0 && (b as unknown[]).length > 0)) return a === undefined ? { k } : { k, was: a };
  const by = (a as unknown[]).length > 0 ? ka : kb;
  const before = new Map((a as unknown[]).map((x) => [idOf(x, by), x]));
  const after = new Map((b as unknown[]).map((x) => [idOf(x, by), x]));
  const items: ItemWas[] = [];
  for (const [id, x] of before) if (!same(x, after.get(id))) items.push({ id, was: x });
  for (const id of after.keys()) if (!before.has(id)) items.push({ id });
  return { k, items, order: [...before.keys()], ...(by === "name" ? { by } : {}) };
}

function screenWas(a: Screen, b: Screen): ScreenWas | undefined {
  const x = a as unknown as Obj;
  const y = b as unknown as Obj;
  const was: Record<string, unknown> = {};
  const gone: string[] = [];
  for (const f of new Set([...Object.keys(y), ...Object.keys(x)])) {
    if (same(x[f], y[f])) continue;
    if (x[f] === undefined) gone.push(f);
    else was[f] = x[f];
  }
  if (Object.keys(was).length === 0 && gone.length === 0) return undefined;
  return gone.length === 0 ? { id: a.id, was } : { id: a.id, was, gone };
}

/** What `next` changed of `was`, as before-images; empty lists when the write changed nothing a row keeps. */
export function changesOf(was: Game, next: Game): { readonly screens: readonly ScreenWas[]; readonly keys: readonly KeyWas[] } {
  const after = new Map(next.screens.map((s) => [s.id, s]));
  const before = new Set(was.screens.map((s) => s.id));
  const screens: ScreenWas[] = [];
  was.screens.forEach((s, at) => {
    const b = after.get(s.id);
    if (b === undefined) screens.push({ id: s.id, del: s, at });
    else {
      const w = screenWas(s, b);
      if (w !== undefined) screens.push(w);
    }
  });
  for (const s of next.screens) if (!before.has(s.id)) screens.push({ id: s.id, add: true });
  const x = was as unknown as Obj;
  const y = next as unknown as Obj;
  const keys: KeyWas[] = [];
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (!NOT_KEYS.has(k) && !same(x[k], y[k])) keys.push(keyWas(k, x[k], y[k]));
  return { screens, keys };
}

/* ── putting a row back ───────────────────────────────────────────────────── */

/** The fields of a screen-edit's before-image, in the order the row names them. */
export const fieldsOf = (w: ScreenWas): readonly string[] => ("was" in w ? [...Object.keys(w.was), ...(w.gone ?? [])] : []);

/** One screen as it was before the row: undefined for one the row added. */
export function screenBefore(now: Screen | undefined, w: ScreenWas): Screen | undefined {
  if ("add" in w) return undefined;
  if ("del" in w) return w.del;
  if (now === undefined) return undefined;
  const out: Record<string, unknown> = { ...(now as unknown as Obj), ...w.was };
  for (const f of w.gone ?? []) delete out[f];
  return out as unknown as Screen;
}

/** A key's value before the row (undefined: absent). */
export function keyBefore(now: unknown, w: KeyWas): unknown {
  if (!("items" in w)) return w.was;
  const by = w.by ?? "id";
  const held = new Map((Array.isArray(now) ? now : []).map((x: unknown) => [idOf(x, by), x]));
  const items = new Map(w.items.map((i) => [i.id, i]));
  const out = w.order.flatMap((id) => {
    const i = items.get(id);
    const x = i === undefined ? held.get(id) : i.was;
    return x === undefined ? [] : [x];
  });
  return out.length === 0 && now === undefined ? undefined : out;
}

/** The game with the row's before-images put back - `screens` and `keys` filter which (all by default). No stamp, no
 *  retired list: those are the store's. */
export function undoRow(g: Game, row: Pick<Revision, "screens" | "keys">, only?: { readonly screens?: ReadonlySet<string>; readonly keys?: ReadonlySet<string> }): Game {
  let screens = [...g.screens];
  for (const w of row.screens) {
    if (only?.screens !== undefined && !only.screens.has(w.id)) continue;
    const i = screens.findIndex((s) => s.id === w.id);
    const back = screenBefore(i < 0 ? undefined : screens[i], w);
    if (back === undefined) screens = screens.filter((s) => s.id !== w.id);
    else if (i >= 0) screens[i] = back;
    else screens.splice(Math.min("del" in w ? w.at : screens.length, screens.length), 0, back);
  }
  const out: Record<string, unknown> = { ...(g as unknown as Obj), screens };
  for (const w of row.keys) {
    if (only?.keys !== undefined && !only.keys.has(w.k)) continue;
    const v = keyBefore(out[w.k], w);
    if (v === undefined) delete out[w.k];
    else out[w.k] = v;
  }
  return out as unknown as Game;
}

/** The game as it stood just after row `n`, and just before it: every later row undone, then that one. */
export function sidesOf(rows: readonly Revision[], now: Game, n: number): { readonly before: Game; readonly after: Game } | undefined {
  const i = rows.findIndex((r) => r.n === n);
  const row = rows[i];
  if (row === undefined) return undefined;
  let after = now;
  for (let j = rows.length - 1; j > i; j -= 1) after = undoRow(after, rows[j] as Revision);
  return { before: undoRow(after, row), after };
}

/** A Server Action's writer: an agent's token writes as the agent, a session as the owner. */
export const revByActor = (actor: { readonly kind: string }, act: string): RevBy => ({ kind: actor.kind === "agent" ? "agent" : "owner", act });
