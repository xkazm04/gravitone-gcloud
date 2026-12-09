// RENDER ONE STRIP — headless capture, encode, contact sheet, and the four
// automated pre-gates. Built on the shared export kernel
// (lib/export/headless.ts) the music-video export already stands on.
//
// The page is LLM-authored code, so it is loaded with every network request
// aborted: only file: and data: may resolve. It draws into the DOM and the
// harness screenshots the viewport — SVG, CSS and DOM type cannot be read back
// from a canvas, and a screenshot is what a viewer sees.
//
// The gates are RECORDED, never enforced: a failed gate is a badge on the
// triage card, because the gate decides what may land in the registry, never
// what the operator is allowed to look at (intake render-proof v2.12).

import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { errorMessage } from "@gt/domain/errors";
import { pathToFileURL } from "node:url";

import { chromium, type Browser, type Page } from "playwright";

import { makeWorkDir, videoArgs, withEncoderFallback } from "../../lib/export/headless";
import { STRIP_FPS, STRIP_FRAMES, STRIP_SIZE, type StripGates, type StripLane } from "../../lib/foundry/strips/types";
import { BUDGET, bounded, ffmpegTo } from "./deadline.mts";
import { measureText } from "./measure.mts";

/**
 * Chromium for strips, with incremental rasterization switched off.
 *
 * Measured 2026-10-06 on a pure strip (every value derived from t): two
 * identical sequential walks 0..180 ended on DIFFERENT pixels (about 0.05%,
 * anti-aliasing at tile seams), while cold renders were identical. Partial
 * raster reuses tiles across frames, so a frame's pixels depended on the
 * frames before it - the exact property the seek gate measures - and the
 * gate failed authors for the renderer's history. With these three flags
 * cold, sequential and repeated walks are byte-identical.
 */
export async function launchHeadless(): Promise<Browser> {
  return chromium.launch({ headless: true, args: ["--disable-partial-raster", "--disable-gpu", "--disable-lcd-text"] });
}

const READY_TIMEOUT_MS = 30_000;
const FRAME_TIMEOUT_MS = 15_000;
/** Frames the seek gate re-renders cold, deliberately out of order. */
const SEEK_FRAMES = [180, 0, 120];
/** Frames the legibility gate measures text on. */
const LEGIBILITY_FRAMES = [30, 120, 210];
const FLOOR_AT_1080 = 26;
const KEEP_NAMES_SHIM = "window.__name = window.__name || function (f) { return f; };";

export interface RenderResult {
  ok: boolean;
  gates?: StripGates;
  files: Partial<Record<"mp4" | "webm" | "poster" | "sheet", string>>;
  renderMs: number;
  error?: string;
}

export async function openStrip(browser: Browser, htmlPath: string, lane: StripLane, frames?: number): Promise<Page> {
  const { width, height } = STRIP_SIZE[lane];
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.route("**/*", (route) => {
    const u = route.request().url();
    return u.startsWith("file:") || u.startsWith("data:") ? route.continue() : route.abort();
  });
  // tsx (esbuild keepNames) wraps named inner functions of an evaluate
  // callback in `__name(...)`, which does not exist in the page.
  await page.addInitScript(KEEP_NAMES_SHIM);
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  // One outer deadline over the load and the ready wait: a loop in the page's top-level script blocks
  // both, and the in-page timeout below cannot fire inside it (deadline.mts).
  const dims = await bounded(browser, BUDGET.open, "opening the strip page", async () => {
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load", timeout: READY_TIMEOUT_MS });
    await page.evaluate(
      async (ms) => {
        const w = window as unknown as { STRIP_READY?: unknown; renderFrameAt?: unknown };
        const t0 = performance.now();
        while (w.STRIP_READY === undefined || w.STRIP_READY === false) {
          if (performance.now() - t0 > ms) throw new Error("window.STRIP_READY was never set");
          await new Promise((r) => setTimeout(r, 50));
        }
        await w.STRIP_READY;
        await document.fonts.ready;
        if (typeof w.renderFrameAt !== "function") throw new Error("window.renderFrameAt is not a function");
      },
      READY_TIMEOUT_MS,
    );
    return page.evaluate(() => (window as unknown as { STRIP?: { width: number; height: number; frames?: number } }).STRIP);
  });
  if (!dims || dims.width !== width || dims.height !== height) {
    throw new Error(`window.STRIP is ${JSON.stringify(dims)}, the ${lane} lane is ${width}x${height}`);
  }
  // A full render holds the page to its count; a page that says none is the contract's 240 (lib/foundry/strips/lint.ts
  // stripFramesRule reads it the same way). One cold frame (renderFrame) asks for no count.
  if (frames !== undefined && (dims.frames ?? STRIP_FRAMES) !== frames) throw new Error(`window.STRIP.frames is ${dims.frames ?? "undeclared"}, this render takes ${frames}`);
  if (pageErrors.length) throw new Error(`page error at load: ${pageErrors[0]}`);
  return page;
}

/**
 * ONE frame of a strip, cold: a fresh page, `renderFrameAt(i)`, a screenshot - nothing encoded, no gate run
 * (spark stats-reels: a stats idea's tile is its strip's frame 120, the frame renderStrip's poster is). The
 * same three flags and the same page setup as a full render, so the frame is the one the reel would show.
 */
export async function renderFrame(opts: { browser: Browser; htmlPath: string; lane: StripLane; i: number }): Promise<Buffer> {
  const page = await openStrip(opts.browser, opts.htmlPath, opts.lane);
  try {
    await drawFrame(page, opts.i);
    return await shot(page);
  } finally {
    await page.close();
  }
}

/**
 * Frame `to`, WARM: one page draws `from..to` in order and the last is photographed. Beside `renderFrame` (the same
 * frame cold) this is the seek gate in miniature - a page whose frame depends on the frames before it shows here in
 * seconds, before a full render is spent finding out (pipeline/reel.mts `proof`).
 */
export async function renderWalk(opts: { browser: Browser; htmlPath: string; lane: StripLane; from: number; to: number }): Promise<Buffer> {
  const page = await openStrip(opts.browser, opts.htmlPath, opts.lane);
  try {
    for (let i = Math.max(0, opts.from); i <= opts.to; i++) await drawFrame(page, i);
    return await shot(page);
  } finally {
    await page.close();
  }
}

/** `fn` under an outer deadline of this process (deadline.mts); the page's own timers are not trusted. */
const guard = <T,>(page: Page, ms: number, what: string, fn: () => Promise<T>): Promise<T> => {
  const browser = page.context().browser();
  return browser === null ? fn() : bounded(browser, ms, what, fn);
};

export const drawFrame = (page: Page, i: number): Promise<void> => guard(page, BUDGET.frame, `renderFrameAt(${i})`, () => drawFrameIn(page, i));

async function drawFrameIn(page: Page, i: number): Promise<void> {
  await page.evaluate(
    async ({ i, ms }) => {
      const w = window as unknown as { renderFrameAt: (i: number) => unknown };
      await Promise.race([
        Promise.resolve(w.renderFrameAt(i)),
        new Promise((_, rej) => setTimeout(() => rej(new Error(`renderFrameAt(${i}) took over ${ms} ms`)), ms)),
      ]);
    },
    { i, ms: FRAME_TIMEOUT_MS },
  );
}

export const shot = (page: Page) => guard(page, BUDGET.still, "the screenshot", () => page.screenshot({ type: "png", animations: "disabled", caret: "hide" }));

/** Pixel comparison and motion statistics, computed in a blank page. */
export async function imageLab(browser: Browser) {
  const page = await browser.newPage();
  await page.setContent("<!doctype html><body></body>");
  await page.evaluate(KEEP_NAMES_SHIM);
  const toUrl = (b: Buffer, mime = "image/png") => `data:${mime};base64,${b.toString("base64")}`;
  return {
    async diffFraction(a: Buffer, b: Buffer): Promise<number> {
      if (a.equals(b)) return 0;
      return page.evaluate(
        async ([ua, ub]) => {
          const load = (u: string) =>
            new Promise<HTMLImageElement>((res, rej) => {
              const im = new Image();
              im.onload = () => res(im);
              im.onerror = () => rej(new Error("decode"));
              im.src = u;
            });
          const [ia, ib] = await Promise.all([load(ua), load(ub)]);
          const c = document.createElement("canvas");
          c.width = ia.naturalWidth;
          c.height = ia.naturalHeight;
          const x = c.getContext("2d", { willReadFrequently: true })!;
          x.drawImage(ia, 0, 0);
          const da = x.getImageData(0, 0, c.width, c.height).data;
          x.clearRect(0, 0, c.width, c.height);
          x.drawImage(ib, 0, 0);
          const db = x.getImageData(0, 0, c.width, c.height).data;
          let diff = 0;
          for (let k = 0; k < da.length; k += 4) {
            if (Math.abs(da[k] - db[k]) > 2 || Math.abs(da[k + 1] - db[k + 1]) > 2 || Math.abs(da[k + 2] - db[k + 2]) > 2) diff++;
          }
          return diff / (da.length / 4);
        },
        [toUrl(a), toUrl(b)],
      );
    },
    /** Mean luminance per sample and mean absolute change between neighbours, at 96 px wide. */
    // One sample per evaluate: a 2-minute 1920x1080 cut samples 241 frames, and handing them all over as one
    // argument (~hundreds of MB of base64) closed the page mid-call (measured 2026-11-24, ai-lookups long). Only the
    // 96-px grey of the previous sample is kept in the page between calls; the numbers are the same as before.
    async motion(samples: Buffer[]): Promise<{ luma: number[]; delta: number[] }> {
      const luma: number[] = [];
      const delta: number[] = [];
      for (const b of samples) {
        const r = await page.evaluate(async (u) => {
          const w = window as unknown as { __motionPrev?: Float32Array };
          const c = document.createElement("canvas");
          const x = c.getContext("2d", { willReadFrequently: true })!;
          const im = await new Promise<HTMLImageElement>((res) => {
            const i = new Image();
            i.onload = () => res(i);
            i.src = u;
          });
          c.width = 96;
          c.height = Math.round((96 * im.naturalHeight) / im.naturalWidth);
          x.drawImage(im, 0, 0, c.width, c.height);
          const d = x.getImageData(0, 0, c.width, c.height).data;
          const g = new Float32Array(d.length / 4);
          let sum = 0;
          for (let k = 0, j = 0; k < d.length; k += 4, j++) {
            g[j] = 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
            sum += g[j];
          }
          let dl: number | null = null;
          const prev = w.__motionPrev;
          if (prev !== undefined && prev.length === g.length) {
            let s = 0;
            for (let j = 0; j < g.length; j++) s += Math.abs(g[j] - prev[j]);
            dl = s / g.length;
          }
          w.__motionPrev = g;
          return { luma: sum / g.length, delta: dl };
        }, toUrl(b));
        luma.push(r.luma);
        if (r.delta !== null) delta.push(r.delta);
      }
      await page.evaluate(() => { delete (window as unknown as { __motionPrev?: Float32Array }).__motionPrev; });
      return { luma, delta };
    },
    close: () => page.close(),
  };
}

/**
 * `frames` is the brief's (spark scout-vision S5: a full reel runs 30 s - 2 min); absent, STRIP_FRAMES - every strip
 * of the 8 s contract renders exactly as it did. The gates scale with it: motion is judged over its own seconds and
 * the contact sheet spaces its twelve frames over the whole length.
 */
export async function renderStrip(opts: { browser: Browser; htmlPath: string; outDir: string; lane: StripLane; frames?: number }): Promise<RenderResult> {
  const { browser, htmlPath, outDir, lane } = opts;
  const frames = opts.frames ?? STRIP_FRAMES;
  const seconds = Math.round(frames / STRIP_FPS);
  const sheetEvery = Math.max(1, Math.floor(frames / 12));
  const t0 = Date.now();
  const work = await makeWorkDir("strip-");
  const framesDir = path.join(work, "frames");
  await mkdir(framesDir, { recursive: true });
  await mkdir(outDir, { recursive: true });
  const fname = (i: number) => path.join(framesDir, `f${String(i).padStart(6, "0")}.png`);
  let page: Page | undefined;
  let cold: Page | undefined;
  try {
    // 1. Sequential capture, measuring text on the way past.
    page = await openStrip(browser, htmlPath, lane, frames);
    const legibility: Awaited<ReturnType<typeof measureText>>[] = [];
    const capture = page;
    await guard(capture, BUDGET.capture(frames), `capturing ${frames} frames`, async () => {
      for (let i = 0; i < frames; i++) {
        await drawFrame(capture, i);
        await writeFile(fname(i), await shot(capture));
        if (LEGIBILITY_FRAMES.includes(i)) legibility.push(await guard(capture, BUDGET.still, "measuring the text", () => measureText(capture)));
      }
    });

    // 2. Seek gate: a fresh page, entered cold and out of order.
    cold = await openStrip(browser, htmlPath, lane, frames);
    const lab = await imageLab(browser);
    const seekDiffs: number[] = [];
    for (const i of SEEK_FRAMES) {
      await drawFrame(cold, i);
      seekDiffs.push(await lab.diffFraction(await shot(cold), await readFile(fname(i))));
    }

    // 3. Motion gate: samples every half second.
    const sampleIdx = Array.from({ length: Math.floor(frames / 15) }, (_, k) => k * 15).concat(frames - 1);
    const mo = await lab.motion(await Promise.all(sampleIdx.map((i) => readFile(fname(i)))));
    await lab.close();

    // 4. Encode: master mp4, grid webm, poster, contact sheet.
    const { width } = STRIP_SIZE[lane];
    const mp4 = path.join(outDir, "strip.mp4");
    await withEncoderFallback("strips/render", async (enc) => {
      await ffmpegTo(["-framerate", String(STRIP_FPS), "-i", path.join(framesDir, "f%06d.png"), ...videoArgs(enc), "-pix_fmt", "yuv420p", "-movflags", "+faststart"], mp4, BUDGET.mp4(frames));
    });
    await ffmpegTo([
      "-framerate", String(STRIP_FPS), "-i", path.join(framesDir, "f%06d.png"),
      "-vf", `scale=${Math.round(width / 2)}:-2`, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36",
      "-row-mt", "1", "-deadline", "good", "-cpu-used", "4", "-an",
    ], path.join(outDir, "strip.webm"), BUDGET.webm(frames));
    await ffmpegTo(["-i", fname(120), "-vf", `scale=${Math.round(width / 2)}:-2`, "-q:v", "3"], path.join(outDir, "poster.jpg"), BUDGET.still);
    const cell = lane === "edu" ? "480:-2" : "270:-2";
    await ffmpegTo([
      "-framerate", String(STRIP_FPS), "-i", path.join(framesDir, "f%06d.png"),
      "-vf", `select='not(mod(n\\,${sheetEvery}))',scale=${cell},tile=4x3:padding=6:color=0x111111`,
      "-frames:v", "1", "-update", "1",
    ], path.join(outDir, "sheet.png"), BUDGET.sheet(frames));
    // Landed by rename, as the encodes are: a copy cut short never sits at the name a reader opens.
    const f0 = path.join(outDir, "frame0.png");
    await copyFile(fname(0), `${f0}.partial`).then(() => rename(`${f0}.partial`, f0)).catch(() => rm(`${f0}.partial`, { force: true }).catch(() => {}));

    // 5. Gates, recorded.
    const maxSeek = Math.max(...seekDiffs);
    const minPx = Math.min(...legibility.map((l) => l.minPx));
    const smallest = legibility.find((l) => l.minPx === minPx);
    const outsideMax = Math.max(...legibility.map((l) => l.outside));
    const measured = legibility.reduce((s, l) => s + l.measured, 0);
    const canvases = legibility[0]?.canvases ?? 0;
    const activeSeconds = new Set(mo.delta.map((d, k) => (d > 0.6 ? Math.floor((sampleIdx[k + 1] - 1) / STRIP_FPS) : -1)).filter((s) => s >= 0)).size;
    const darkest = Math.min(...mo.luma);
    const gates: StripGates = {
      seek: {
        ok: maxSeek <= 0.0005,
        detail: `cold frames ${SEEK_FRAMES.join(",")}: max ${(maxSeek * 100).toFixed(3)}% pixels differ (bar 0.05%)`,
      },
      legibility:
        measured === 0
          ? { ok: canvases > 0, detail: canvases > 0 ? "text drawn on canvas, not measured" : "no visible text found" }
          : {
              ok: minPx >= FLOOR_AT_1080 - 1 && outsideMax === 0,
              detail: `smallest ${minPx.toFixed(0)}px at 1080w ("${smallest?.sample ?? ""}"), bar ${FLOOR_AT_1080}; ${outsideMax} text box(es) outside the safe box`,
            },
      motion: {
        ok: activeSeconds >= 3 && darkest > 2,
        detail: `motion in ${activeSeconds}/${seconds} s (bar 3); darkest sample luma ${darkest.toFixed(1)}`,
      },
      length: { ok: true, detail: `${frames} frames at ${STRIP_FPS} fps` },
    };
    return { ok: true, gates, files: { mp4: "strip.mp4", webm: "strip.webm", poster: "poster.jpg", sheet: "sheet.png" }, renderMs: Date.now() - t0 };
  } catch (e) {
    return { ok: false, files: {}, renderMs: Date.now() - t0, error: errorMessage(e) };
  } finally {
    // A close can hang on a renderer that never answers: it too is bounded, and kills the browser.
    for (const pg of [page, cold]) if (pg !== undefined) await guard(pg, BUDGET.still, "closing the page", () => pg.close()).catch(() => {});
    await rm(work, { recursive: true, force: true }).catch(() => {});
  }
}

/** Mean absolute grey difference between contact sheets, pairwise, at 160 px
 *  wide — the replica-discrimination instrument. Same-lane sheets share a size. */
export async function sheetDistances(browser: Browser, sheets: string[]): Promise<number[][]> {
  const page = await browser.newPage();
  try {
    await page.setContent("<!doctype html><body></body>");
    await page.evaluate(KEEP_NAMES_SHIM);
    const urls = await Promise.all(sheets.map(async (f) => `data:image/png;base64,${(await readFile(f)).toString("base64")}`));
    return await page.evaluate(async (us) => {
      const c = document.createElement("canvas");
      const x = c.getContext("2d", { willReadFrequently: true })!;
      const g: Float32Array[] = [];
      for (const u of us) {
        const im = await new Promise<HTMLImageElement>((res) => {
          const i = new Image();
          i.onload = () => res(i);
          i.src = u;
        });
        c.width = 160;
        c.height = Math.round((160 * im.naturalHeight) / im.naturalWidth);
        x.drawImage(im, 0, 0, c.width, c.height);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        const a = new Float32Array(d.length / 4);
        for (let k = 0, j = 0; k < d.length; k += 4, j++) a[j] = 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
        g.push(a);
      }
      return g.map((a) =>
        g.map((b) => {
          const n = Math.min(a.length, b.length);
          let s = 0;
          for (let j = 0; j < n; j++) s += Math.abs(a[j] - b[j]);
          return s / n;
        }),
      );
    }, urls);
  } finally {
    await page.close();
  }
}
