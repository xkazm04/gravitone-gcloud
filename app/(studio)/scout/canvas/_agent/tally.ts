// TALLIES FROM THE SCENE - the numbers a tally piece shows, computed from the live scene (spark canvas-agent). An
// agent names a metric; it never writes a figure. Pure: scene types only.
import type { Scene, Scope } from "../_canvas/scene/types.ts";
import type { TallyMetric, TallyRow } from "./kinds.ts";

/** WP-1 implements. */
export function tallyRows(_scene: Scene, _metric: TallyMetric, _scope?: Scope): TallyRow[] {
  return [];
}
