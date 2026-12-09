import type { Assign, Choice, Expr } from "./game.ts";
import { leavesOf, type FlagValue } from "./gameExpr.ts";
import { exploring, type Exploration, type ExploreOptions, type ExploreWatch, type Witness } from "./gameExplore.ts";
import { clampTo, rulesOf, type Bounds, type PlayGame, type PlayScreen, type Step } from "./gamePlay.ts";
import { choiceKey, type Finding } from "./gameValidate.ts";
import { gameGraph, walk as reachedBy, type GameGraph } from "./gameValidate.graph.ts";

// WHAT THE SEARCH READS OF A CHOICE (tiger C3; pool P01, P08): ./gameExplore.ts follows every position and keeps four facts;
// this file watches the same search (ExploreWatch) and keeps three more, so a game is searched once for all of them.
//
// RE-DONE. A choice open at a position where everything it sets already holds: taking it changes nothing (the letter
// steamed open a second time). Only a choice that sets and never adds is read: an add changes a number unless it is held
// at a bound, and a meter at its end is no fault. An either/or is left out - two choices on one screen setting one flag to
// two values - since taking the side already taken is the player's answer, not a repeat. A checked choice is left out:
// its fail writes something else. The witness is the first such position, by the fewest picks, and it plays.
//
// ECHO. Two open choices on one screen that leave the player in the same remembered position wherever both are open.
// The search already names a position by what any later condition can read (the screen, those flags, the `once` choices
// that still matter), so two steps that arrive at one position number are one future for every choice and route. A
// line's condition is read too: a flag only lines read is no part of the search's position, so a pair writing it
// differently is no echo however the values fall. Two choices the validator already calls a `false-choice` are its, not
// this file's. A checked choice is left out: where its roll falls is not the player's to pick.
//
// DECIDES. A choice decides where the endings still reachable after it differ from those after another choice open
// there. Every position gets the set of endings reachable from it, filled backward over the search's own steps until it
// holds still (a loop needs more than one pass). Only a finished search can say it, so an unfinished one leaves it
// out: unknown, never "decides nothing". These are readings, never findings; re-done and echo become warnings
// (./gameValidate.ts SEARCH_KINDS) in lib/games/check.ts, which drops the ones the owner settled as written.

type ReadScreen = PlayScreen & { readonly lines?: readonly { readonly when?: Expr }[] };
/** What the readings read of a game: a play cut with its lines' conditions. A whole Game fits. */
export type ReadGame = PlayGame & { readonly screens: readonly ReadScreen[] };

/** A choice open where all it sets holds: at `positions` of the `open` positions where it is offered. */
export type Redone = { readonly screenId: string; readonly choiceId: string; readonly witness: Witness; readonly positions: number; readonly open: number };
/** Two choices that leave the same remembered position at every one of the `positions` where both are open. */
export type Echo = { readonly screenId: string; readonly choiceId: string; readonly sibling: string; readonly witness: Witness; readonly positions: number };
export type Readings = {
  readonly redone: readonly Redone[];
  readonly echoes: readonly Echo[];
  /** `<screen>/<choice>` that changes which endings stay reachable; absent while the search is unfinished: unknown. */
  readonly decides?: readonly string[];
  /** How many choices are ever open beside another: the ones `decides` weighs. Absent with it. */
  readonly weighed?: number;
};
export type Searched = Exploration & { readonly readings: Readings };

/** The key the owner's settled list holds a reading by. */
export const readingKey = (r: Redone | Echo): string => ("sibling" in r ? `echo:${r.screenId}/${r.choiceId}|${r.sibling}` : `re-done:${r.screenId}/${r.choiceId}`);

/** Per screen, the flags a condition there or later reads, by which conditions are counted. Endings are left by nothing. */
function readsLater(g: ReadGame, graph: GameGraph, of: (s: ReadScreen) => readonly (Expr | undefined)[]): readonly ReadonlySet<string>[] {
  const at = new Map<string, number[]>();
  g.screens.forEach((s, i) => {
    for (const x of of(s)) for (const c of leavesOf(x)) at.set(c.flag, [...(at.get(c.flag) ?? []), i]);
  });
  const out = g.screens.map(() => new Set<string>());
  for (const [flag, seeds] of at) reachedBy(g.screens.length, seeds, graph.pred).forEach((hit, i) => { if (hit === 1) out[i]?.add(flag); });
  return out;
}

const writesTo = (c: Choice, flag: string): string => JSON.stringify((c.sets ?? []).filter((a) => a.flag === flag));
/** What a choice's sets leave each flag at, a number held in its bounds; the last write to a flag wins. */
const wanted = (sets: readonly Assign[], bounds: Bounds): readonly { readonly flag: string; readonly value: FlagValue }[] =>
  [...new Map(sets.map((a) => [a.flag, typeof a.value === "number" ? clampTo(a.value, bounds.get(a.flag)) : a.value])).entries()].map(([flag, value]) => ({ flag, value }));
const setsOnly = (c: Choice): boolean => (c.sets?.length ?? 0) > 0 && (c.sets ?? []).every((a) => a.op === "set");
/** One flag set to two values by two choices on one screen. */
const eitherOr = (c: Choice, d: Choice): boolean => (c.sets ?? []).some((a) => (d.sets ?? []).some((b) => b.op === "set" && b.flag === a.flag && b.value !== a.value));

type Pair = { readonly a: number; readonly b: number; both: number; differ: boolean; first: number };
type Redo = { readonly slot: number; readonly want: readonly { readonly flag: string; readonly value: FlagValue }[]; open: number; positions: number; first: number };

/** Numbers in an Int32Array that doubles as it fills. */
class Ints {
  #a = new Int32Array(4096);
  size = 0;
  put(i: number, v: number): void {
    while (i >= this.#a.length) {
      const b = new Int32Array(this.#a.length * 2);
      b.set(this.#a);
      this.#a = b;
    }
    this.#a[i] = v;
    if (i >= this.size) this.size = i + 1;
  }
  push(v: number): void {
    this.put(this.size, v);
  }
  at(i: number): number {
    return this.#a[i] ?? -1;
  }
}

/** The watcher and what it reads once the search is done. */
function watcher(g: ReadGame) {
  const graph = gameGraph(g);
  const rules = rulesOf(g);
  const checked = (c: Choice): boolean => rules.checks && c.check !== undefined;
  const wayReads = readsLater(g, graph, (s) => (s.ending === undefined ? [...s.choices, ...(s.next ?? [])].map((w) => w.when) : []));
  const lineReads = readsLater(g, graph, (s) => (s.lines ?? []).map((l) => l.when));
  const slotOf = g.screens.map((s) => {
    const m = new Map<string, number>();
    s.choices.forEach((c, k) => { if (!m.has(c.id)) m.set(c.id, k); });
    return m;
  });
  const redos = g.screens.map((s, i): Redo[] =>
    s.ending !== undefined ? [] : s.choices.flatMap((c, k) => (slotOf[i]?.get(c.id) === k && setsOnly(c) && !checked(c) && !s.choices.some((d) => d !== c && eitherOr(c, d)) ? [{ slot: k, want: wanted(c.sets ?? [], rules.bounds), open: 0, positions: 0, first: -1 }] : [])),
  );
  const pairs = g.screens.map((s, i): Pair[] => {
    if (s.ending !== undefined) return [];
    const out: Pair[] = [];
    s.choices.forEach((c, a) => {
      if (slotOf[i]?.get(c.id) !== a || checked(c)) return;
      s.choices.forEach((d, b) => {
        if (b <= a || slotOf[i]?.get(d.id) !== b || checked(d) || d.to !== c.to || choiceKey(c) === choiceKey(d)) return;
        const to = graph.index.get(c.to) ?? -1;
        const unpinned = [...(lineReads[to] ?? [])].filter((f) => !(wayReads[to]?.has(f) ?? false));
        if (unpinned.every((f) => writesTo(c, f) === writesTo(d, f))) out.push({ a, b, both: 0, differ: false, first: -1 });
      });
    });
    return out;
  });

  // The search's own steps, for the endings each position can still reach: per position its screen and its first edge;
  // per edge where it arrives and by which choice (its slot on the screen, -1 for a route).
  const screenAt = new Ints();
  const firstEdge = new Ints();
  const edgeTo = new Ints();
  const edgeSlot = new Ints();
  const ends = new Map<number, number>();
  const endBit = new Map<number, number>();
  g.screens.forEach((s, i) => { if (s.ending !== undefined) endBit.set(i, endBit.size); });
  const slots = Math.max(1, ...g.screens.map((s) => s.choices.length));
  const base: number[] = [];
  g.screens.reduce((sum, s) => (base.push(sum), sum + s.choices.length), 0);
  let witness: (screenId: string, n: number) => Witness = (screenId) => ({ screenId, picks: [] });
  // Per slot, where its step arrives at the position in hand: stamped with the position, so nothing needs clearing.
  const stamp = new Int32Array(slots).fill(-1);
  const toSlot = new Int32Array(slots);

  const watch: ExploreWatch = {
    start: (w) => { witness = w; },
    at: (n: number, i: number, here: Step, steps: readonly Step[], to: readonly number[]) => {
      screenAt.put(n, i);
      firstEdge.put(n, edgeTo.size);
      const bit = endBit.get(i);
      if (bit !== undefined) ends.set(n, bit);
      for (let k = 0; k < steps.length; k += 1) {
        const via = steps[k]?.via;
        const slot = via !== undefined && "choice" in via ? (slotOf[i]?.get(via.choice) ?? -1) : -1;
        const t = to[k] ?? -1;
        edgeTo.push(t);
        edgeSlot.push(slot);
        if (slot >= 0 && stamp[slot] !== n) {
          stamp[slot] = n;
          toSlot[slot] = t;
        }
      }
      for (const r of redos[i] ?? []) {
        if (stamp[r.slot] !== n) continue;
        r.open += 1;
        let same = true;
        for (const x of r.want) if (here.flags[x.flag] !== x.value) same = false;
        if (!same) continue;
        r.positions += 1;
        if (r.first < 0) r.first = n;
      }
      for (const p of pairs[i] ?? []) {
        if (stamp[p.a] !== n || stamp[p.b] !== n) continue;
        p.both += 1;
        if (p.first < 0) p.first = n;
        if (toSlot[p.a] !== toSlot[p.b] || (toSlot[p.a] ?? -1) < 0) p.differ = true;
      }
    },
  };
  const edgesOf = (n: number, states: number): readonly [number, number] => [firstEdge.at(n), n + 1 < states ? firstEdge.at(n + 1) : edgeTo.size];

  /** Each position's reachable endings, one bit per ending screen, filled backward until they hold still. */
  function* reachable(states: number, words: number): Generator<number, Uint32Array> {
    const mask = new Uint32Array(states * words);
    for (const [n, bit] of ends) mask[n * words + (bit >>> 5)] = (mask[n * words + (bit >>> 5)] ?? 0) | (1 << (bit & 31));
    for (let moved = true; moved; ) {
      moved = false;
      for (let n = states - 1; n >= 0; n -= 1) {
        const [from, until] = edgesOf(n, states);
        for (let e = from; e < until; e += 1) {
          const t = edgeTo.at(e);
          if (t < 0) continue;
          for (let w = 0; w < words; w += 1) {
            const v = (mask[n * words + w] ?? 0) | (mask[t * words + w] ?? 0);
            if (v === mask[n * words + w]) continue;
            mask[n * words + w] = v;
            moved = true;
          }
        }
      }
      yield states;
    }
    return mask;
  }

  /** The choices whose endings differ from another's open beside them, and the choices ever open beside another. */
  function weigh(states: number, mask: Uint32Array, words: number): { readonly decides: readonly string[]; readonly weighed: number } {
    const decides = new Uint8Array(base.length === 0 ? 0 : (base[base.length - 1] ?? 0) + (g.screens[g.screens.length - 1]?.choices.length ?? 0));
    const weighed = new Uint8Array(decides.length);
    const union = new Uint32Array(slots * words);
    const open = new Int32Array(slots);
    stamp.fill(-1);
    for (let n = 0; n < states; n += 1) {
      const [from, until] = edgesOf(n, states);
      if (until - from < 2) continue;
      let k = 0;
      for (let e = from; e < until; e += 1) {
        const slot = edgeSlot.at(e);
        const t = edgeTo.at(e);
        if (slot < 0 || t < 0) continue;
        if (stamp[slot] !== n) {
          stamp[slot] = n;
          open[k] = slot;
          k += 1;
          union.fill(0, slot * words, slot * words + words);
        }
        for (let w = 0; w < words; w += 1) union[slot * words + w] = (union[slot * words + w] ?? 0) | (mask[t * words + w] ?? 0);
      }
      if (k < 2) continue;
      const at = base[screenAt.at(n)] ?? 0;
      for (let a = 0; a < k; a += 1) {
        const sa = open[a] ?? 0;
        weighed[at + sa] = 1;
        for (let b = 0; b < k && decides[at + sa] !== 1; b += 1) {
          const sb = open[b] ?? 0;
          for (let w = 0; w < words; w += 1) if (b !== a && union[sa * words + w] !== union[sb * words + w]) decides[at + sa] = 1;
        }
      }
    }
    const named = (marks: Uint8Array): string[] => g.screens.flatMap((s, i) => s.choices.flatMap((c, k) => (marks[(base[i] ?? 0) + k] === 1 ? [`${s.id}/${c.id}`] : [])));
    return { decides: named(decides), weighed: named(weighed).length };
  }

  function* read(x: Exploration): Generator<number, Readings> {
    const redone = g.screens.flatMap((s, i) => (redos[i] ?? []).filter((r) => r.positions > 0).map((r): Redone => ({ screenId: s.id, choiceId: s.choices[r.slot]?.id ?? "", witness: witness(s.id, r.first), positions: r.positions, open: r.open })));
    const echoes = g.screens.flatMap((s, i) => (pairs[i] ?? []).filter((p) => p.both > 0 && !p.differ).map((p): Echo => ({ screenId: s.id, choiceId: s.choices[p.a]?.id ?? "", sibling: s.choices[p.b]?.id ?? "", witness: witness(s.id, p.first), positions: p.both })));
    if (!x.complete || endBit.size === 0) return { redone, echoes };
    const words = Math.ceil(endBit.size / 32);
    const mask = yield* reachable(x.states, words);
    return { redone, echoes, ...weigh(x.states, mask, words) };
  }
  return { watch, read };
}

/** The search with its readings, in pieces: it yields as ./gameExplore.ts exploring does, and once per backward pass. */
export function* searching(g: ReadGame, o: Omit<ExploreOptions, "watch">): Generator<number, Searched> {
  const w = watcher(g);
  const x = yield* exploring(g, { maxStates: o.maxStates, watch: w.watch });
  return { ...x, readings: yield* w.read(x) };
}

/** The search with its readings at once. */
export function searchGameReadings(g: ReadGame, o: Omit<ExploreOptions, "watch">): Searched {
  const it = searching(g, o);
  let r = it.next();
  while (r.done !== true) r = it.next();
  return r.value;
}

const spell = (a: Assign): string => `${a.flag} = ${typeof a.value === "string" ? JSON.stringify(a.value) : String(a.value)}`;

/** Re-done and echo as warnings, the ones settled as written left out; `choices` finds a choice's sets for the words. */
export function readingFindings(r: Readings, settled: ReadonlySet<string>, setsOf: (screenId: string, choiceId: string) => readonly Assign[] = () => []): readonly Finding[] {
  return [
    ...r.redone.filter((x) => !settled.has(readingKey(x))).map((x): Finding => {
      const what = setsOf(x.screenId, x.choiceId).map(spell).join(", ");
      return { kind: "re-done", screenId: x.screenId, at: x.choiceId, message: `Choice \`${x.choiceId}\` on ${x.screenId} is open where ${what === "" ? "all it sets" : what} already holds, at ${x.positions} of ${x.open} positions.` };
    }),
    ...r.echoes.filter((x) => !settled.has(readingKey(x))).map((x): Finding => ({ kind: "echo", screenId: x.screenId, at: `${x.choiceId}|${x.sibling}`, message: `Choices \`${x.choiceId}\` and \`${x.sibling}\` on ${x.screenId} leave the same remembered state wherever both are open.` })),
  ];
}
