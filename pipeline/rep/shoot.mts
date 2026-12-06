// STUB (spark robot-repertory WP0): final signatures, filled by WP1.
import { RepError } from "../../lib/rep/types.ts";

export interface ShootReport {
  readonly out: string;
  readonly frames: number;
  readonly renderer: string;
  readonly gpu: boolean;
  readonly msPerFrame: number;
}
/** A sketch drawn by the stage page into a SILENT mp4 (default `sketches/<id>/animatic.mp4`). `captions: false` draws none. */
export async function shootSketch(_o: { readonly sketch: string; readonly out?: string; readonly captions?: boolean; readonly prefer?: "gpu" | "cpu" }): Promise<ShootReport> {
  throw new RepError("shootSketch is not built yet.");
}
/** Timeline frames as PNGs, `<outDir>/f-<frame>.png`. */
export async function shootStills(_o: { readonly sketch: string; readonly frames: readonly number[]; readonly outDir: string; readonly captions?: boolean; readonly prefer?: "gpu" | "cpu" }): Promise<readonly string[]> {
  throw new RepError("shootStills is not built yet.");
}
