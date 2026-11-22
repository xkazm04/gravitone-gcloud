import { CHANGES_SHOWN, type PartChange } from "@gt/domain/partView";

// THE ONE KEYED STRUCTURAL DIFFER (tiger C1): what changed between two states of a part, read off
// the kind's OWN view data computed over each state - so a change is in the work's terms
// (`units › <unit> › plate › state  empty → ready`) and no kind writes diff code of its own.
//
// Lists of objects are matched by identity, not position: the first of `id`, `cardId`, `slotId`,
// `key`, `at` that every element carries, unique. A change is reported at the deepest keyed node;
// an element that came or went is one change, not one per field. Fields a view DERIVES from the
// rest (a tally, a unit's pips) move whenever their input does: they are reported only when nothing
// else changed, so a plate's render reads as the plate, not as the plate and its count.

const KEYS = ["id", "cardId", "slotId", "key", "at"] as const;
const DERIVED: ReadonlySet<string> = new Set(["tally", "pips"]);
const SHOWN_CHARS = 80;

type Obj = Readonly<Record<string, unknown>>;
const plain = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
/** A value's JSON with every object's keys sorted: a record read back through its door may hold
 *  the same fields in another order, and that is not a change. */
const sorted = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (plain(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)) ?? "undefined";
/** Equal as data, whatever the key order. */
export const same = (a: unknown, b: unknown): boolean => a === b || sorted(a) === sorted(b);

/** A value as a change line draws it: absent is null, text as itself, the rest as cut JSON. */
function shown(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : JSON.stringify(v);
  return s.length > SHOWN_CHARS ? `${s.slice(0, SHOWN_CHARS - 1)}…` : s;
}

/** The field that keys every element of both lists, unique within each; null when none does. */
function keyField(a: readonly unknown[], b: readonly unknown[]): string | null {
  const all = [...a, ...b];
  if (all.length === 0 || !all.every(plain)) return null;
  return (
    KEYS.find((k) => {
      const unique = (xs: readonly unknown[]): boolean => {
        const ids = xs.map((x) => (x as Obj)[k]);
        return ids.every((id) => typeof id === "string" && id !== "") && new Set(ids).size === ids.length;
      };
      return unique(a) && unique(b);
    }) ?? null
  );
}

function walk(a: unknown, b: unknown, path: readonly string[], out: PartChange[], derived: PartChange[]): void {
  if (same(a, b)) return;
  const into = DERIVED.has(path.at(-1) ?? "") ? derived : out;
  if (Array.isArray(a) && Array.isArray(b)) {
    const k = keyField(a, b);
    if (k !== null) {
      const by = (xs: readonly unknown[]) => new Map(xs.map((x) => [String((x as Obj)[k]), x]));
      const ma = by(a);
      const mb = by(b);
      const ids = [...ma.keys(), ...[...mb.keys()].filter((id) => !ma.has(id))];
      for (const id of ids) walk(ma.get(id), mb.get(id), [...path, id], into, derived);
      return;
    }
    if (a.length === b.length && a.every(plain) && b.every(plain)) {
      a.forEach((x, i) => walk(x, b[i], [...path, String(i)], into, derived));
      return;
    }
  } else if (plain(a) && plain(b)) {
    for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[f], b[f], [...path, f], into, derived);
    return;
  }
  into.push({ path, before: shown(a), after: shown(b) });
}

/** Every change from `before` to `after`, at most CHANGES_SHOWN of them; the rest counted. */
export function diffData(before: unknown, after: unknown): { readonly changes: readonly PartChange[]; readonly more: number } {
  const out: PartChange[] = [];
  const derived: PartChange[] = [];
  walk(before, after, [], out, derived);
  const all = out.length > 0 ? out : derived;
  return { changes: all.slice(0, CHANGES_SHOWN), more: Math.max(0, all.length - CHANGES_SHOWN) };
}
