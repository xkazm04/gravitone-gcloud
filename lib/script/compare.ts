// A STAGED REVISION, BEAT BY BEAT, BEFORE ANYONE ACCEPTS IT (tiger C3a; registry quality-gates
// `waiver-names-its-finding` for the accept half, the comparison is what that waiver is read
// against). A version holds its own beats and attribution where the edit plan wrote some
// (versions.ts `beats`, `attribution`); until now the staged block showed its label, its gate and
// its refusals, and the person accepting it could not see what the model had changed.
//
// Pure, and a READ: it compares the chain the accepted version speaks with the one the staged
// version would, for one candidate. Opening it writes nothing.
//
// MATCHING. A beat is matched by its stable id where both sides carry one; otherwise by the
// longest common run of (kind, label) in order, so a beat that only moved in time is RETIMED, not
// cut-and-added, and two beats that swapped text are not mistaken for each other. What matches
// nothing on the accepted side is CUT, on the staged side ADDED.
//
// A SIMULATED version re-weights cards and never moves a beat (versions.ts header): it is
// compared by its weights, never drawn as prose it did not write.

import type { Usage } from "@/lib/script/impact";
import type { Beat } from "@/lib/script/types";
import type { Version } from "@/lib/script/versions";

export type BeatChange = "kept" | "rewritten" | "retimed" | "cut" | "added";

export type BeatRow = {
  readonly key: string;
  readonly change: BeatChange;
  readonly before?: { readonly at: string; readonly text: string };
  readonly after?: { readonly at: string; readonly text: string };
  readonly cardsBefore: readonly string[];
  readonly cardsAfter: readonly string[];
};

export type ChainCompare =
  | { readonly engine: "model"; readonly renderId: string; readonly rows: readonly BeatRow[] }
  | { readonly engine: "simulated"; readonly renderId: string; readonly weights: readonly { readonly cardId: string; readonly before: number; readonly after: number }[] };

type Side = { readonly beats: readonly Beat[]; readonly cards: (b: Beat) => readonly string[] };
const idOf = (b: Beat): string | undefined => (b as Beat & { beatId?: string }).beatId;
const labelKey = (b: Beat): string => `${b.kind}|${b.label}`;
const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Index pairs (i in a, j in b) of the longest common subsequence under `eq`. */
function lcs<T>(a: readonly T[], b: readonly T[], eq: (x: T, y: T) => boolean): [number, number][] {
  const n = a.length;
  const m = b.length;
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i]![j] = eq(a[i]!, b[j]!) ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (eq(a[i]!, b[j]!)) {
      out.push([i, j]);
      i++;
      j++;
    } else if (t[i + 1]![j]! >= t[i]![j + 1]!) i++;
    else j++;
  }
  return out;
}

/** Which staged beat each accepted beat became: by stable id first, then by (kind, label) order. */
function pairs(a: readonly Beat[], b: readonly Beat[]): Map<number, number> {
  const out = new Map<number, number>();
  const bById = new Map(b.flatMap((x, j) => (idOf(x) === undefined ? [] : [[idOf(x)!, j] as const])));
  a.forEach((x, i) => {
    const id = idOf(x);
    const j = id === undefined ? undefined : bById.get(id);
    if (j !== undefined) out.set(i, j);
  });
  const restA = a.map((_, i) => i).filter((i) => !out.has(i));
  const taken = new Set(out.values());
  const restB = b.map((_, j) => j).filter((j) => !taken.has(j));
  for (const [i, j] of lcs(restA, restB, (x, y) => labelKey(a[x]!) === labelKey(b[y]!))) out.set(restA[i]!, restB[j]!);
  return out;
}

/** The rows, in the staged chain's order, each cut beat placed after the row it followed. */
export function compareBeats(before: Side, after: Side): BeatRow[] {
  const p = pairs(before.beats, after.beats);
  const back = new Map([...p].map(([i, j]) => [j, i]));
  const rows: BeatRow[] = [];
  const cutRow = (i: number): BeatRow => {
    const x = before.beats[i]!;
    return { key: idOf(x) ?? `${x.at}|${labelKey(x)}`, change: "cut", before: { at: x.at, text: x.text }, cardsBefore: before.cards(x), cardsAfter: [] };
  };
  let nextCut = 0;
  const flushCutsBefore = (limit: number) => {
    for (; nextCut < limit; nextCut++) if (!p.has(nextCut)) rows.push(cutRow(nextCut));
  };
  after.beats.forEach((y, j) => {
    const i = back.get(j);
    if (i === undefined) {
      rows.push({ key: idOf(y) ?? `${y.at}|${labelKey(y)}`, change: "added", after: { at: y.at, text: y.text }, cardsBefore: [], cardsAfter: after.cards(y) });
      return;
    }
    flushCutsBefore(i);
    nextCut = Math.max(nextCut, i + 1);
    const x = before.beats[i]!;
    const change: BeatChange = x.text.trim() !== y.text.trim() ? "rewritten" : x.at !== y.at ? "retimed" : "kept";
    rows.push({ key: idOf(y) ?? idOf(x) ?? `${x.at}|${labelKey(x)}`, change, before: { at: x.at, text: x.text }, after: { at: y.at, text: y.text }, cardsBefore: before.cards(x), cardsAfter: after.cards(y) });
  });
  flushCutsBefore(before.beats.length);
  return rows;
}

/** A row whose cards moved though its words may not have: an attribution change. */
export const recarded = (r: BeatRow): boolean => r.change !== "cut" && r.change !== "added" && !same(r.cardsBefore, r.cardsAfter);

/** The accepted version against the staged one, for one candidate. `attributionOf` is the
 *  shipped attribution a version without its own falls back to (the script view's rule). */
export function compareVersions(
  candidate: { readonly id: string; readonly beats: readonly Beat[] },
  accepted: Version,
  staged: Version,
  attributionOf: (renderId: string) => Readonly<Record<string, readonly string[]>>,
): ChainCompare {
  const rid = candidate.id;
  if (staged.engine !== "model" || staged.beats?.[rid] === undefined) {
    const cards = new Set([...Object.keys(accepted.impact[rid] ?? {}), ...Object.keys(staged.impact[rid] ?? {})]);
    const sec = (v: Version, c: string): number => (v.impact[rid]?.[c] as Usage | undefined)?.seconds ?? 0;
    const weights = [...cards].map((c) => ({ cardId: c, before: sec(accepted, c), after: sec(staged, c) })).filter((w) => w.before !== w.after);
    return { engine: "simulated", renderId: rid, weights };
  }
  const side = (v: Version): Side => {
    const attr = v.attribution?.[rid] ?? attributionOf(rid);
    return { beats: v.beats?.[rid] ?? candidate.beats, cards: (b) => attr[b.at] ?? [] };
  };
  return { engine: "model", renderId: rid, rows: compareBeats(side(accepted), side(staged)) };
}
