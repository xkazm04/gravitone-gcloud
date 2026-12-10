import type { GamePromise, PromiseRule } from "./game.ts";
import { holds } from "./gameExpr.ts";
import type { Exploration, ExploreMark, ExploreWatch, Witness } from "./gameExplore.ts";
import { offered, rulesOf, spoken, type Step, type Taken } from "./gamePlay.ts";
import { onceEvent, promiseGap, promiseReads } from "./gamePromise.ts";
import { lineOnlyReads, writesTo, type ReadGame } from "./gameReadings.ts";
import { gameGraph } from "./gameValidate.graph.ts";

// A PROMISE PROVED OVER EVERY POSITION (tiger L1; pool P16, P18, P07, P15, P20). The same search the readings watch
// (./gameSearch.ts), told two more things so that merging two positions never hides a breach: each promise's flags count as
// read at its screen and before it (ExploreOptions.reads), and a `once` promise leaves a mark on the walk once its event
// happened, kept only while its screen can still be reached (ExploreOptions.marks, as a spent `once` choice is kept).
//
// FOUR ANSWERS. broken - a position breaks it, and the walk there plays, failed rolls included (the first found, so by the
// fewest steps); holds - the search finished, no position breaks it, and some position met its premise; never exercised - the
// search finished and no position met its premise (a promise about a screen nobody reaches, or a condition that never holds
// there, says nothing); unknown - the search stopped early and found no breach. Each carries how many positions met it, and a
// two-sided never how many stood on its other side, so an unvisited side shows as 0.
//
// THE PREMISE. never: a position on its screen where `when` holds (the screen alone: any position there); reaches: an arrival;
// once: the event itself; matters: a position where both choices are open.

export type PromiseState = "holds" | "broken" | "never-exercised" | "unknown";
export type PromiseProof = {
  readonly id: string;
  readonly state: PromiseState;
  /** Positions that met its premise. */
  readonly met: number;
  /** A two-sided never: positions on its other side, where the choice must stay offered. */
  readonly otherwise?: number;
  /** The first position that breaks it, as a walk that plays there. */
  readonly walk?: Witness;
  /** Why the game cannot hold it as written: a screen, choice or line it names is gone. */
  readonly gap?: string;
};

type Held = { readonly p: GamePromise; readonly i: number; met: number; other: number; first: number; extra?: { readonly pick?: string; readonly failed: boolean; readonly screen: string } };
const markKey = (id: string): string => `promise:${id}`;

/** The promise watcher of a search, the reads and marks it needs, and the answers once the search is done. */
export function promiseWatcher(g: ReadGame, promises: readonly GamePromise[]) {
  const graph = gameGraph(g);
  const rules = rulesOf(g);
  const lineOnly = lineOnlyReads(g, graph);
  const live = promises.filter((p) => promiseGap(g, p.holds) === undefined);
  const held: Held[] = live.map((p) => ({ p, i: graph.index.get(p.holds.screen) ?? -1, met: 0, other: 0, first: -1 }));
  const at = g.screens.map((): Held[] => []);
  const arriveAt = g.screens.map((): Held[] => []);
  for (const h of held) {
    const r = h.p.holds;
    if (r.kind === "once" && r.choice === undefined) arriveAt[h.i]?.push(h);
    else at[h.i]?.push(h);
  }
  const marks: ExploreMark[] = held.flatMap((h) => {
    const r = h.p.holds;
    if (r.kind !== "once") return [];
    const s = g.screens[h.i];
    return [{ key: markKey(h.p.id), screen: r.screen, on: r.choice === undefined ? "arrive" : "take", sets: (st: Step) => onceEvent(s, r, st, r.choice === undefined ? undefined : r.screen) } as const];
  });
  const reads = live.map((p) => ({ screen: p.holds.screen, flags: promiseReads(g, p.holds) }));
  let witness: (screenId: string, n: number) => Witness = (screenId) => ({ screenId, picks: [] });
  const screenOf = new Map<number, string>();
  const breach = (h: Held, n: number, extra?: Held["extra"]): void => {
    if (h.first >= 0) return;
    h.first = n;
    if (extra !== undefined) h.extra = extra;
  };

  const choiceOf = (st: Step): string | undefined => (st.via !== undefined && "choice" in st.via ? st.via.choice : undefined);
  const watch: ExploreWatch = {
    start: (w) => { witness = w; },
    at: (n, i, here, steps, to, taken: Taken) => {
      const s = g.screens[i];
      if (s === undefined) return;
      if (n === 0) for (const h of arriveAt[i] ?? []) if (h.p.holds.kind === "once" && onceEvent(s, h.p.holds, here, undefined)) h.met += 1;
      for (const st of steps) {
        const j = graph.index.get(st.screen) ?? -1;
        for (const h of arriveAt[j] ?? []) {
          const r = h.p.holds;
          if (r.kind !== "once" || !onceEvent(g.screens[j], r, st, s.id)) continue;
          h.met += 1;
          if (taken.has(markKey(h.p.id))) { screenOf.set(n, s.id); breach(h, n, { ...pickOf(st), screen: st.screen }); }
        }
      }
      for (const h of at[i] ?? []) {
        if (rule(h, h.p.holds, n, s, here, steps, to, taken)) screenOf.set(n, s.id);
      }
    },
  };
  const pickOf = (st: Step): { readonly pick?: string; readonly failed: boolean } => {
    const c = choiceOf(st);
    const failed = st.via !== undefined && "roll" in st.via && st.via.roll?.ok === false;
    return c === undefined ? { failed } : { pick: c, failed };
  };

  /** One position judged by one promise on its screen; true when it breaks it here. */
  function rule(h: Held, r: PromiseRule, n: number, s: ReadGame["screens"][number], here: Step, steps: readonly Step[], to: readonly number[], taken: Taken): boolean {
    const was = h.first;
    if (r.kind === "never") {
      const meets = holds(r.when, here.flags);
      if (r.choice !== undefined) {
        const up = offered(s, here.flags, taken).some((c) => c.id === r.choice);
        if (meets) { h.met += 1; if (up) breach(h, n); }
        else if (r.otherwise === "open") { h.other += 1; if (!up) breach(h, n); }
      } else if (r.line !== undefined) {
        if (meets) { h.met += 1; if (spoken(s.lines ?? [], here.flags).some((l) => l.id === r.line)) breach(h, n); }
      } else if (meets) {
        h.met += 1;
        breach(h, n);
      }
    } else if (r.kind === "reaches") {
      h.met += 1;
      if (!holds(r.when, here.flags)) breach(h, n);
    } else if (r.kind === "once") {
      // A choice taken a second time: the step from here, with the mark already on the walk.
      for (const st of steps) {
        if (choiceOf(st) !== r.choice) continue;
        h.met += 1;
        if (taken.has(markKey(h.p.id))) breach(h, n, { ...pickOf(st), screen: st.screen });
      }
    } else {
      const toOf = new Map<string, number[]>();
      steps.forEach((st, k) => { const c = choiceOf(st); if (c !== undefined) toOf.set(c, [...(toOf.get(c) ?? []), to[k] ?? -1]); });
      const open = s.choices.filter((c) => toOf.get(c.id)?.length === 1 && !(rules.checks && c.check !== undefined));
      const pairs = r.choices === undefined ? open.flatMap((a, k) => open.slice(k + 1).map((b) => [a, b] as const)) : open.filter((c) => c.id === r.choices?.[0]).flatMap((a) => open.filter((c) => c.id === r.choices?.[1]).map((b) => [a, b] as const));
      for (const [a, b] of pairs) {
        h.met += 1;
        const x = toOf.get(a.id)?.[0] ?? -1;
        const y = toOf.get(b.id)?.[0] ?? -1;
        const j = graph.index.get(a.to) ?? -1;
        if (x >= 0 && x === y && (lineOnly[j] ?? []).every((f) => writesTo(a, f) === writesTo(b, f))) breach(h, n);
      }
    }
    return was < 0 && h.first >= 0;
  }

  /** Each promise's answer, in the order given; one the game cannot hold names its gap. */
  function read(x: Exploration): readonly PromiseProof[] {
    return promises.map((p): PromiseProof => {
      const gap = promiseGap(g, p.holds);
      if (gap !== undefined) return { id: p.id, state: "unknown", met: 0, gap };
      const h = held.find((y) => y.p === p);
      if (h === undefined) return { id: p.id, state: "unknown", met: 0 };
      const two = p.holds.kind === "never" && p.holds.otherwise === "open" ? { otherwise: h.other } : {};
      if (h.first >= 0) {
        const w = witness(screenOf.get(h.first) ?? p.holds.screen, h.first);
        const e = h.extra;
        const walk: Witness =
          e === undefined
            ? w
            : { screenId: e.screen, picks: e.pick === undefined ? w.picks : [...w.picks, e.pick], ...(e.failed || w.fails !== undefined ? { fails: [...(w.fails ?? []), ...(e.failed ? [w.picks.length] : [])] } : {}) };
        return { id: p.id, state: "broken", met: h.met, ...two, walk };
      }
      if (!x.complete) return { id: p.id, state: "unknown", met: h.met, ...two };
      return { id: p.id, state: h.met + h.other === 0 ? "never-exercised" : "holds", met: h.met, ...two };
    });
  }
  return { watch, reads, marks, read };
}
