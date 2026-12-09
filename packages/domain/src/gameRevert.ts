import { err, ok, type Result } from "./errors.ts";
import type { Game, Screen } from "./game.ts";
import { spotOf, spotKey } from "./gameOwned.ts";
import { fieldsOf, keyBefore, screenBefore, undoRow, type KeyWas, type Revision, type ScreenWas } from "./gameRevision.ts";

// A REVISION PUT BACK, AND THE CAP THAT FOLDS OLD ROWS (tiger games-making C2), pure.
//
// A revert writes back one row's before-images onto the game as it is now, except where a later row touched the same
// screen field or key: that screen (or key) is refused and named with the row that touched it, and the rest is put back.
// Nothing is merged. A screen the row removed comes back - under a fresh id when its own is retired, since a save may
// still name the removed screen and a new screen under its id would be another place - and every restored reference to
// it follows. The revert is itself a row, so a revert is undone the same way.

/** What a screen entry of a row touches: some fields, or the whole screen (added or removed). */
const touchOf = (w: ScreenWas): ReadonlySet<string> | "whole" => ("was" in w ? new Set(fieldsOf(w)) : "whole");

const clash = (a: ReadonlySet<string> | "whole", b: ReadonlySet<string> | "whole"): boolean => a === "whole" || b === "whole" || [...a].some((f) => b.has(f));

export type Reverted = {
  readonly game: Game;
  /** Each screen or key held back, with the later row that touched it: "s-460 (#7)". */
  readonly refused: readonly string[];
  /** A removed screen brought back under a fresh id: old id to new. */
  readonly renamed: Readonly<Record<string, string>>;
  /** The owner's marks the revert restores (`mark`) and drops (`lift`): the row's, inverted, on what it put back. */
  readonly own: { readonly mark: readonly string[]; readonly lift: readonly string[] };
};

/** A mark the revert restores or drops, its screen renamed if it came back under a fresh id; undefined when the revert
 *  held its screen (or the locations) back, or the screen is no longer in the game. */
function markOn(key: string, g: Game, held: ReadonlySet<string>, renamed: ReadonlyMap<string, string>): string | undefined {
  const p = spotOf(key);
  if (p === undefined) return undefined;
  if (p.on === "location") return held.has("locations") ? undefined : key;
  const id = p.on === "line" ? p.screenId : p.id;
  const to = renamed.get(id) ?? id;
  if (held.has(id) || !g.screens.some((s) => s.id === to)) return undefined;
  return to === id ? key : spotKey(p.on === "line" ? { ...p, screenId: to } : { ...p, id: to });
}

const num = (id: string): number => Number(id.slice(2)) || 0;

/** Every screen reference in a value moved to its new id. */
function retarget<T>(x: T, map: ReadonlyMap<string, string>): T {
  if (Array.isArray(x)) return x.map((y: unknown) => retarget(y, map)) as T;
  if (typeof x !== "object" || x === null) return x;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) out[k] = typeof v === "string" && (k === "to" || k === "start" || k === "screen" || k === "screenId" || k === "from") ? (map.get(v) ?? v) : retarget(v, map);
  return out as T;
}

/** Row `n` of `rows` put back onto `g`; refused whole when it is the game's first row, or when a later row touched every
 *  screen and key it changed. */
export function revertIn(g: Game, rows: readonly Revision[], n: number): Result<Reverted> {
  const i = rows.findIndex((r) => r.n === n);
  const row = rows[i];
  if (row === undefined) return err("not-found", `${g.slug} has no revision #${n}`);
  if (row.created === true) return err("refused", `#${n} is where ${g.slug} came in; there is nothing before it`);
  const later = rows.slice(i + 1);
  const refused: string[] = [];
  const screens = new Set<string>();
  for (const w of row.screens) {
    const t = touchOf(w);
    const by = later.find((r) => r.screens.some((x) => x.id === w.id && clash(t, touchOf(x))));
    if (by === undefined) screens.add(w.id);
    else refused.push(`${w.id} (#${by.n})`);
  }
  const keys = new Set<string>();
  for (const w of row.keys) {
    const by = later.find((r) => r.keys.some((x) => x.k === w.k));
    if (by === undefined) keys.add(w.k);
    else refused.push(`${w.k} (#${by.n})`);
  }
  const marksOnly = row.screens.length === 0 && row.keys.length === 0 && (row.own?.added?.length ?? 0) + (row.own?.dropped?.length ?? 0) > 0;
  if (screens.size === 0 && keys.size === 0 && !marksOnly) return err("conflict", `#${n}: every screen and key it changed was changed again later - ${refused.join(", ")}`);
  const undone = undoRow(g, row, { screens, keys });
  const retired = new Set(g.retired ?? []);
  let free = Math.max(0, ...g.screens.map((s) => num(s.id)), ...[...retired].map(num)) + 1;
  const renamed = new Map<string, string>();
  for (const w of row.screens) if ("del" in w && screens.has(w.id) && retired.has(w.id)) renamed.set(w.id, `s-${free++}`);
  const held = new Set(refused.map((x) => x.split(" ")[0] ?? ""));
  const owned = (g: Game) => {
    const on = (ks: readonly string[] | undefined): readonly string[] => (ks ?? []).flatMap((k) => markOn(k, g, held, renamed) ?? []);
    return { mark: on(row.own?.dropped), lift: on(row.own?.added) };
  };
  if (renamed.size === 0) return ok({ game: undone, refused, renamed: {}, own: owned(undone) });
  const restored = new Set([...screens].filter((id) => row.screens.some((w) => w.id === id && !("add" in w))));
  const moved = undone.screens.map((s): Screen => (restored.has(s.id) ? { ...retarget(s, renamed), id: renamed.get(s.id) ?? s.id } : s));
  const out: Record<string, unknown> = { ...undone, screens: moved };
  for (const k of keys) if (out[k] !== undefined) out[k] = retarget(out[k], renamed);
  return ok({ game: out as unknown as Game, refused, renamed: Object.fromEntries(renamed), own: owned(out as unknown as Game) });
}

/* ── the cap ──────────────────────────────────────────────────────────────── */

function foldScreen(a: ScreenWas, b: ScreenWas): ScreenWas | undefined {
  if ("add" in a) return "del" in b ? undefined : a;
  if ("del" in a || "add" in b) return a;
  if ("del" in b) return { id: a.id, del: screenBefore(b.del, a) as Screen, at: b.at };
  const held = new Set(fieldsOf(a));
  const was = { ...a.was };
  const gone = [...(a.gone ?? [])];
  for (const [f, v] of Object.entries(b.was)) if (!held.has(f)) was[f] = v;
  for (const f of b.gone ?? []) if (!held.has(f)) gone.push(f);
  return gone.length === 0 ? { id: a.id, was } : { id: a.id, was, gone };
}

function foldKey(a: KeyWas, b: KeyWas): KeyWas {
  if (!("items" in a)) return a;
  if (!("items" in b)) {
    const v = keyBefore(b.was, a);
    return v === undefined ? { k: a.k } : { k: a.k, was: v };
  }
  const held = new Set(a.items.map((x) => x.id));
  return { ...a, items: [...a.items, ...b.items.filter((x) => !held.has(x.id))] };
}

/** Two rows as one snapshot: what stood before the older, put back over what the newer left. */
export function foldPair(a: Revision, b: Revision): Revision {
  const screens = new Map(a.screens.map((w) => [w.id, w] as const));
  const gone = new Set<string>();
  for (const w of b.screens) {
    const held = screens.get(w.id);
    if (held === undefined) {
      if (!gone.has(w.id)) screens.set(w.id, w);
      continue;
    }
    const f = foldScreen(held, w);
    if (f === undefined) {
      screens.delete(w.id);
      gone.add(w.id);
    } else screens.set(w.id, f);
  }
  const keys = new Map(a.keys.map((w) => [w.k, w] as const));
  for (const w of b.keys) {
    const held = keys.get(w.k);
    keys.set(w.k, held === undefined ? w : foldKey(held, w));
  }
  const aa = a.own?.added ?? [];
  const ad = a.own?.dropped ?? [];
  const added = [...aa, ...(b.own?.added ?? []).filter((k) => !ad.includes(k) && !aa.includes(k))];
  const dropped = [...ad, ...(b.own?.dropped ?? []).filter((k) => !aa.includes(k) && !ad.includes(k))];
  const own = { ...(added.length === 0 ? {} : { added }), ...(dropped.length === 0 ? {} : { dropped }) };
  return { n: a.n, at: b.at, from: a.from, screens: [...screens.values()], keys: [...keys.values()], findings: { before: a.findings.before, after: b.findings.after }, ...(Object.keys(own).length === 0 ? {} : { own }), folded: (a.folded ?? 1) + (b.folded ?? 1) };
}

/** The rows under the cap: past `max`, the oldest are folded into one snapshot so that `keep` rows remain. The game's first
 *  row stays as it is. */
export function capRows(rows: readonly Revision[], max: number, keep: number): readonly Revision[] {
  if (rows.length <= max) return rows;
  const head = rows[0]?.created === true ? 1 : 0;
  const cut = rows.length - keep + 1;
  if (cut - head < 2) return rows;
  const old = rows.slice(head, cut);
  const snap = old.slice(1).reduce(foldPair, old[0] as Revision);
  return [...rows.slice(0, head), snap, ...rows.slice(cut)];
}
