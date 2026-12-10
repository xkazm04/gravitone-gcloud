import type { GamePromise } from "./game.ts";
import { exploring, type Exploration, type ExploreWatch } from "./gameExplore.ts";
import { promiseWatcher, type PromiseProof } from "./gamePromiseSearch.ts";
import { readingsWatcher, type ReadGame, type Readings } from "./gameReadings.ts";

// THE ONE SEARCH WITH EVERYTHING IT IS WATCHED FOR (tiger C3, L1): ./gameExplore.ts follows every position once; the readings
// of the choices (./gameReadings.ts) and the proof of each promise (./gamePromiseSearch.ts) watch that same pass, so a check
// costs one search however much it reads.

export type Searched = Exploration & { readonly readings: Readings; readonly promises: readonly PromiseProof[] };
export type SearchOptions = { readonly maxStates: number; readonly promises?: readonly GamePromise[] };

const both = (a: ExploreWatch, b: ExploreWatch): ExploreWatch => ({
  start: (w) => {
    a.start(w);
    b.start(w);
  },
  at: (n, i, here, steps, to, taken) => {
    a.at(n, i, here, steps, to, taken);
    b.at(n, i, here, steps, to, taken);
  },
});

/** The search with its readings and its promises' proofs, in pieces: it yields as exploring does, and once per backward pass. */
export function* searching(g: ReadGame, o: SearchOptions): Generator<number, Searched> {
  const r = readingsWatcher(g);
  const ps = o.promises ?? [];
  const p = ps.length === 0 ? undefined : promiseWatcher(g, ps);
  const x = yield* exploring(g, { maxStates: o.maxStates, watch: p === undefined ? r.watch : both(r.watch, p.watch), ...(p === undefined ? {} : { reads: p.reads, marks: p.marks }) });
  return { ...x, readings: yield* r.read(x), promises: p === undefined ? [] : p.read(x) };
}

/** The search at once. */
export function searchGameReadings(g: ReadGame, o: SearchOptions): Searched {
  const it = searching(g, o);
  let r = it.next();
  while (r.done !== true) r = it.next();
  return r.value;
}
