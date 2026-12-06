// STUB (spark robot-repertory WP0): final signatures, filled by WP1.
import { RepError, type Kit, type Sketch } from "./types.ts";

/** `kit/kit.json`, checked. */
export async function readKit(): Promise<Kit> {
  throw new RepError("readKit is not built yet.");
}
/** A sketch from unknown JSON; throws RepError naming the first field that is wrong. */
export function parseSketch(_x: unknown): Sketch {
  throw new RepError("parseSketch is not built yet.");
}
/** `sketches/<id>/sketch.json`, parsed. */
export async function readSketch(_id: string): Promise<Sketch> {
  throw new RepError("readSketch is not built yet.");
}
/** Every id the sketch names that the kit does not hold, and every beat out of order or out of time. Empty = clean. */
export function lintSketch(_sketch: Sketch, _kit: Kit): readonly string[] {
  throw new RepError("lintSketch is not built yet.");
}
