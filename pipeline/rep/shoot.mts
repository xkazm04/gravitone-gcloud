// SHOOT A SKETCH - the stage page (./stage/stage.html) drawn by the reel's film renderer into a SILENT mp4, or
// into PNG stills. Sound is another verb's (takes, mix); this one only proves the picture.
//
// The render site is STAGED in a temp folder and removed after, so the page reads exactly what the sketch names
// and nothing else of the kit:
//
//   <site>/stage.html, stage.js
//   <site>/data/sketch.json, data/kit.json
//   <site>/data/art/sets/<set>/<plate>            from <skin>/sets/<set>/<plate>
//   <site>/data/art/cast/<id>/cards/<card>.png    from <skin>/cast/<id>/cards/<card>.png   (lib/rep/paths.ts cardFile)
//
// LINT FIRST: a sketch that does not lint clean is refused with its lint lines - the page would draw a hole
// where the seventh robot stands, and a hole in an animatic is found by an owner, late.
// A PAGE ERROR IS A FAILED SHOOT: the renderer reports what the page said, and a film whose page complained is
// not written (a 404 on a card is the same hole).

import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { lintSketch, readKit, readSketch } from "../../lib/rep/kit.ts";
import { cardFile, sketchDir, skinDir } from "../../lib/rep/paths.ts";
import { REP_FPS, REP_HEIGHT, REP_WIDTH, RepError, type Kit, type Sketch } from "../../lib/rep/types.ts";
import { renderFilm, renderStills, type FilmSite, type RenderReport } from "../reel/film-render.mts";

export interface ShootReport {
  readonly out: string;
  readonly frames: number;
  readonly renderer: string;
  readonly gpu: boolean;
  readonly msPerFrame: number;
}

const STAGE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "stage");
const STAGE_FILES = ["stage.html", "stage.js"] as const;

/** The whole timeline of a sketch, in frames. */
export const framesOf = (sketch: Sketch): number => Math.round(sketch.seconds * REP_FPS);

/** Where a skin keeps one plate of a set. */
export const plateFile = (skin: string, set: string, plate: string): string => path.join(skinDir(skin), "sets", set, plate);

async function linted(id: string): Promise<{ sketch: Sketch; kit: Kit }> {
  const sketch = await readSketch(id);
  const kit = await readKit();
  const problems = lintSketch(sketch, kit);
  if (problems.length > 0) throw new RepError(`${id} does not lint clean:\n${problems.join("\n")}`);
  return { sketch, kit };
}

/** The art one sketch names: every plate of its set and every card a beat uses, from its skin. */
function artOf(sketch: Sketch, kit: Kit): readonly { readonly from: string; readonly to: string }[] {
  const set = kit.sets.find((s) => s.id === sketch.set)!;
  const plates = set.plates.map((p) => ({ from: plateFile(sketch.skin, set.id, p), to: path.join("sets", set.id, p) }));
  const cards = [...new Set(sketch.beats.map((b) => `${b.who}/${b.card}`))].map((k) => {
    const [who, card] = k.split("/") as [string, string];
    return { from: cardFile(sketch.skin, who, card), to: path.join("cast", who, "cards", `${card}.png`) };
  });
  return [...plates, ...cards];
}

/** The render site of one sketch in a temp folder; `fn` renders from it and the folder is removed after. */
async function staged<T>(id: string, o: { readonly captions?: boolean; readonly prefer?: "gpu" | "cpu" }, fn: (site: FilmSite, sketch: Sketch) => Promise<T>): Promise<T> {
  const { sketch, kit } = await linted(id);
  const art = artOf(sketch, kit);
  const missing = art.filter((a) => !existsSync(a.from)).map((a) => a.from);
  if (missing.length > 0) throw new RepError(`${id} names art the "${sketch.skin}" skin does not hold:\n${missing.join("\n")}`);

  const site = await mkdtemp(path.join(tmpdir(), "rep-stage-"));
  try {
    const data = path.join(site, "data");
    // The renderer answers /data/ from the film's own folder first and a shared one second; this lane shares nothing.
    const shared = path.join(site, "_shared");
    await mkdir(data, { recursive: true });
    await mkdir(shared, { recursive: true });
    for (const f of STAGE_FILES) await copyFile(path.join(STAGE_DIR, f), path.join(site, f));
    await writeFile(path.join(data, "sketch.json"), JSON.stringify(sketch));
    await writeFile(path.join(data, "kit.json"), JSON.stringify(kit));
    for (const a of art) {
      const to = path.join(data, "art", a.to);
      await mkdir(path.dirname(to), { recursive: true });
      await copyFile(a.from, to);
    }
    // The query survives the renderer: it builds `${origin}/${page}` and its server drops what follows `?`.
    const page = o.captions === false ? "stage.html?captions=0" : "stage.html";
    return await fn({ filmDir: site, sharedData: shared, page, width: REP_WIDTH, height: REP_HEIGHT, prefer: o.prefer ?? "gpu" }, sketch);
  } finally {
    // A handle still open on Windows must not turn a finished render into a failure; the OS sweeps its temp folder.
    await rm(site, { recursive: true, force: true, maxRetries: 3 }).catch(() => {
      /* drop: the temp site is disposable, the render's answer stands */
    });
  }
}

function refuseErrors(id: string, r: RenderReport): void {
  if (r.pageErrors.length > 0) throw new RepError(`the stage page complained while drawing ${id}: ${r.pageErrors.join(" | ")}`);
}

/** A sketch drawn by the stage page into a SILENT mp4 (default `sketches/<id>/animatic.mp4`). `captions: false` draws none. */
export async function shootSketch(o: { readonly sketch: string; readonly out?: string; readonly captions?: boolean; readonly prefer?: "gpu" | "cpu" }): Promise<ShootReport> {
  const out = path.resolve(o.out ?? path.join(sketchDir(o.sketch), "animatic.mp4"));
  return staged(o.sketch, o, async (site, sketch) => {
    const r = await renderFilm({ ...site, step: 1, out });
    const want = framesOf(sketch);
    if (r.pageErrors.length > 0 || r.frames !== want) await rm(out, { force: true });
    refuseErrors(o.sketch, r);
    if (r.frames !== want) throw new RepError(`${o.sketch} is ${sketch.seconds} s, ${want} frames, and the stage drew ${r.frames}.`);
    return { out, frames: r.frames, renderer: r.renderer, gpu: r.gpu, msPerFrame: r.msPerFrame };
  });
}

/** Timeline frames as PNGs, `<outDir>/f-<frame>.png`. */
export async function shootStills(o: { readonly sketch: string; readonly frames: readonly number[]; readonly outDir: string; readonly captions?: boolean; readonly prefer?: "gpu" | "cpu" }): Promise<readonly string[]> {
  if (o.frames.length === 0) throw new RepError("No frames were asked for.");
  const outDir = path.resolve(o.outDir);
  return staged(o.sketch, o, async (site, sketch) => {
    const last = framesOf(sketch) - 1;
    // The renderer clamps a frame past the end to the last one; a still named f-999 that shows frame 179 is a lie.
    const past = o.frames.filter((f) => !Number.isInteger(f) || f < 0 || f > last);
    if (past.length > 0) throw new RepError(`${o.sketch} has frames 0 to ${last}; asked for ${past.join(", ")}.`);
    const shots = o.frames.map((frame) => ({ frame, out: path.join(outDir, `f-${frame}.png`) }));
    const r = await renderStills({ ...site, shots });
    if (r.pageErrors.length > 0) for (const s of shots) await rm(s.out, { force: true });
    refuseErrors(o.sketch, r);
    return shots.map((s) => s.out);
  });
}
