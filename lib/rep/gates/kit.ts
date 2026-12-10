// GATE `kit`: every id the sketch names is something the kit holds. The lint itself is lib/rep/kit.ts; it is
// handed in, so this gate is tested with a lint that is known to refuse (a seventh robot the kit never cast).

import type { GateResult, Kit, Sketch } from "../types.ts";
import { result, why } from "./run.ts";

export type Lint = (sketch: Sketch, kit: Kit) => readonly string[];

/** fail = any lint line: the first line and the count. A kit that could not be read is `unmeasured`. */
export function kitGate(sketch: Sketch, kit: Kit | undefined, lint: Lint, kitWhy?: string): GateResult {
  if (kit === undefined) return result("kit", "unmeasured", `the kit was not read: ${kitWhy ?? "no kit.json"}`);
  let lines: readonly string[];
  try {
    lines = lint(sketch, kit);
  } catch (e) {
    return result("kit", "unmeasured", `the lint did not run: ${why(e)}`);
  }
  if (lines.length === 0) return result("kit", "pass", `${sketch.beats.length} beats, every id in the kit`);
  return result("kit", "fail", lines.length === 1 ? lines[0]! : `${lines[0]!} (first of ${lines.length})`);
}
