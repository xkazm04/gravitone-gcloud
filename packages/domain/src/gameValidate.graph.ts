import type { Game } from "./game.ts";

// THE GAME AS A GRAPH, for ./gameValidate.ts: screens by index, edges by choice (guards ignored - an edge is a
// POSSIBLE transition), and the walks both directions need. Pure, linear in screens + choices.

export type GameGraph = {
  /** Screen id -> index into g.screens (the first screen holding an id wins). */
  readonly index: ReadonlyMap<string, number>;
  /** Successor indices per screen, one per choice whose target exists (duplicates kept). */
  readonly succ: readonly (readonly number[])[];
  readonly pred: readonly (readonly number[])[];
  /** The start's index, or -1 when there is no start or it names no screen. */
  readonly start: number;
};

export function gameGraph(g: Game): GameGraph {
  const index = new Map<string, number>();
  g.screens.forEach((s, i) => {
    if (!index.has(s.id)) index.set(s.id, i);
  });
  const succ: number[][] = g.screens.map(() => []);
  const pred: number[][] = g.screens.map(() => []);
  g.screens.forEach((s, i) => {
    for (const c of s.choices) {
      const j = index.get(c.to);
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
