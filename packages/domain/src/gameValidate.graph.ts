import type { PlayGame } from "./gamePlay.ts";

// THE GAME AS A GRAPH, for ./gameValidate.ts and ./gameExplore.ts: screens by index, edges by choice and by route
// (guards ignored - an edge is a POSSIBLE transition), and the walks both directions need. An ending has no way on
// (./gamePlay.ts), so whatever it holds is no edge. A check's fail is an edge while mechanics `checks` is on, the only
// time a walk takes it. Pure, linear in screens + choices + routes.

export type GameGraph = {
  /** Screen id -> index into g.screens (the first screen holding an id wins). */
  readonly index: ReadonlyMap<string, number>;
  /** Successor indices per screen, one per choice or route whose target exists (duplicates kept). */
  readonly succ: readonly (readonly number[])[];
  readonly pred: readonly (readonly number[])[];
  /** The start's index, or -1 when there is no start or it names no screen. */
  readonly start: number;
};

export function gameGraph(g: Pick<PlayGame, "start" | "screens" | "mechanics">): GameGraph {
  const index = new Map<string, number>();
  g.screens.forEach((s, i) => {
    if (!index.has(s.id)) index.set(s.id, i);
  });
  const succ: number[][] = g.screens.map(() => []);
  const pred: number[][] = g.screens.map(() => []);
  const checks = g.mechanics?.checks !== undefined;
  g.screens.forEach((s, i) => {
    if (s.ending !== undefined) return;
    const fails = checks ? s.choices.flatMap((c) => (c.check === undefined ? [] : [c.check.fail])) : [];
    for (const w of [...s.choices, ...(s.next ?? []), ...fails]) {
      const j = index.get(w.to);
      if (j === undefined) continue;
      succ[i]?.push(j);
      pred[j]?.push(i);
    }
  });
  const start = g.start === undefined ? -1 : (index.get(g.start) ?? -1);
  return { index, succ, pred, start };
}

/** Every index reachable from the seeds along `edges` (the seeds included). */
export function walk(n: number, seeds: readonly number[], edges: readonly (readonly number[])[]): Uint8Array {
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  for (const s of seeds) {
    if (seen[s] === 1) continue;
    seen[s] = 1;
    stack.push(s);
  }
  for (let top = stack.pop(); top !== undefined; top = stack.pop()) {
    for (const j of edges[top] ?? []) {
      if (seen[j] === 1) continue;
      seen[j] = 1;
      stack.push(j);
    }
  }
  return seen;
}
