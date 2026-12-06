// THE GATES - every check a machine can make on a sketch's encoded file before the owner sees it (spark
// robot-repertory WP3). The owner must never be shown a result a machine could have refused; and a gate that has
// never gone red is not a gate, so each one here has a planted failure it is seen to refuse
// (tests/next-server/rep-gates.test.ts).
//
// One module a gate, in GATES order. A red gate is a RESULT, not an exception: `runGates` throws RepError only
// when there is no sketch or no file to read. A gate whose tool is missing or whose input is absent answers
// `unmeasured` with the reason, and `unmeasured` is never `pass`.

import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { lintSketch, readKit, readSketch } from "../kit.ts";
import { gatesFile, sketchDir, sketchFile } from "../paths.ts";
import { readShelf } from "../shelf.ts";
import { GATES, RepError, type GateReport, type GateResult, type Kit, type Sketch } from "../types.ts";
import { buttonGate } from "./button.ts";
import { captionsGate } from "./captions.ts";
import { holdsGate } from "./holds.ts";
import { holesGate } from "./holes.ts";
import { kitGate, type Lint } from "./kit.ts";
import { spawnRunner, why, type Runner } from "./run.ts";
import { shapeGate } from "./shape.ts";
import { soundGate, type ReadShelf } from "./sound.ts";

/** What the gates reach outside themselves for. Each is a value so a test can plant a failure behind it. */
export interface GateDeps {
  readonly readSketch: (id: string) => Promise<Sketch>;
  readonly readKit: () => Promise<Kit>;
  readonly lint: Lint;
  readonly readShelf: ReadShelf;
  readonly run: Runner;
}

export const defaultDeps: GateDeps = { readSketch, readKit, lint: lintSketch, readShelf, run: spawnRunner };

function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(file)
      .on("data", (c) => h.update(c))
      .on("error", reject)
      .on("end", () => resolve(h.digest("hex")));
  });
}

/** The file the gates read: the one named, else the mixed `short.mp4`, else the silent `animatic.mp4`. */
export function gateTarget(sketchId: string, file?: string): string {
  if (file !== undefined) {
    const abs = path.resolve(file);
    if (!existsSync(abs)) throw new RepError(`${abs} does not exist.`);
    return abs;
  }
  for (const name of ["short.mp4", "animatic.mp4"]) {
    const f = path.join(sketchDir(sketchId), name);
    if (existsSync(f)) return f;
  }
  throw new RepError(`${sketchId} has no short.mp4 and no animatic.mp4 to gate.`);
}

/** Every gate on one sketch and one file, in GATES order. Never throws for a red gate. */
export async function gateResults(sketch: Sketch, file: string, deps: GateDeps): Promise<GateResult[]> {
  let kit: Kit | undefined;
  let kitWhy: string | undefined;
  try {
    kit = await deps.readKit();
  } catch (e) {
    kitWhy = why(e);
  }
  // The three decodes run side by side: each is one ffmpeg process and the file is read from the page cache.
  const [shape, holes, holds, sound] = await Promise.all([shapeGate(sketch, file, deps.run), holesGate(file, deps.run), holdsGate(sketch, file, deps.run), soundGate(sketch, file, deps.run, deps.readShelf)]);
  const by: Record<(typeof GATES)[number], GateResult> = { kit: kitGate(sketch, kit, deps.lint, kitWhy), shape, holes, holds, captions: captionsGate(sketch), sound, button: buttonGate(sketch) };
  return GATES.map((g) => by[g]);
}

/** `runGates` with its reach handed in. */
export async function runGatesWith(sketchId: string, file: string | undefined, deps: GateDeps): Promise<GateReport> {
  if (!existsSync(sketchFile(sketchId))) throw new RepError(`${sketchId} is not a sketch: ${sketchFile(sketchId)} does not exist.`);
  const sketch = await deps.readSketch(sketchId);
  const target = gateTarget(sketchId, file);
  const report: GateReport = { sketch: sketchId, of: await sha256(target), at: new Date().toISOString(), results: await gateResults(sketch, target, deps) };
  // Staged beside the name and renamed in: a reader never finds half a report.
  const out = gatesFile(sketchId);
  const tmp = `${out}.${process.pid}.partial`;
  await mkdir(path.dirname(out), { recursive: true });
  try {
    await writeFile(tmp, `${JSON.stringify(report, null, 2)}\n`);
    await rename(tmp, out);
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => { /* drop: the write already failed and that error is the one thrown */ });
    throw e;
  }
  return report;
}

/** Every gate on `file` (default `sketches/<id>/short.mp4`, else `animatic.mp4`), written to `gates.json`. */
export async function runGates(sketch: string, file?: string): Promise<GateReport> {
  return runGatesWith(sketch, file, defaultDeps);
}

export { buttonGate } from "./button.ts";
export { captionsGate } from "./captions.ts";
export { holdsGate } from "./holds.ts";
export { holesGate } from "./holes.ts";
export { kitGate } from "./kit.ts";
export { shapeGate } from "./shape.ts";
export { measureLoudness, soundGate } from "./sound.ts";
export { spawnRunner, ToolMissing, type Runner } from "./run.ts";
