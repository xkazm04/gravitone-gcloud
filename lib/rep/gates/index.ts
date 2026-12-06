// STUB (spark robot-repertory WP0): final signatures, filled by WP3.
import { RepError, type GateReport } from "../types.ts";

/** Every gate on `file` (default `sketches/<id>/short.mp4`, else `animatic.mp4`), written to `gates.json`. */
export async function runGates(_sketch: string, _file?: string): Promise<GateReport> {
  throw new RepError("runGates is not built yet.");
}
