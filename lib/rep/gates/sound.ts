// GATE `sound`: one audio stream, at the loudness the platform plays back (-14 LUFS integrated, +/- 1.0), with
// headroom (true peak <= -1.0 dBTP), and every bed and hit the sketch names on the shelf WITH its source and its
// licence - a sound nobody can say the origin of does not reach a public file.
//
// Loudness is ffmpeg's `ebur128=peak=true`, parsed from its summary - not `measureFile` of lib/audio/sidecar.ts:
// that one starts the Python sidecar, which reads audio files, not an mp4's stream, and this lane must run on a
// machine that has only ffmpeg. A SILENT animatic (no audio stream) is `unmeasured`: not pass, not fail.

import type { GateResult, ShelfEntry, Sketch } from "../types.ts";
import { ffmpegNull, probe, verdict, why, type Runner } from "./run.ts";

export const LUFS_TARGET = -14;
export const LUFS_TOLERANCE = 1.0;
export const TRUE_PEAK_MAX_DB = -1.0;

export type ReadShelf = () => Promise<readonly ShelfEntry[]>;

export interface Loudness {
  readonly lufs: number;
  readonly truePeakDb: number;
}

/** The summary ebur128 prints at the end: `I: -14.0 LUFS` and, under "True peak", `Peak: -11.0 dBFS`. */
export function parseEbur128(stderr: string): Loudness | undefined {
  const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
  const i = /\bI:\s*(-?[\d.]+|-?inf)\s*LUFS/.exec(summary);
  const p = /True peak:\s*Peak:\s*(-?[\d.]+|-?inf)\s*dBFS/.exec(summary);
  if (!stderr.includes("Summary:") || !i || !p) return undefined;
  const n = (x: string): number => (x.endsWith("inf") ? -Infinity : Number(x));
  return { lufs: n(i[1]!), truePeakDb: n(p[1]!) };
}

/** Integrated loudness and true peak of `file`'s first audio stream. Throws when ffmpeg did not run or said nothing. */
export async function measureLoudness(file: string, run: Runner): Promise<Loudness> {
  // framelog=verbose keeps the ten-a-second running lines out of stderr; the summary still prints.
  const stderr = await ffmpegNull(run, file, ["-vn", "-map", "0:a:0", "-af", "ebur128=peak=true:framelog=verbose"]);
  const l = parseEbur128(stderr);
  if (l === undefined) throw new Error("ebur128 printed no summary");
  return l;
}

/** The bed and every hit the sketch names, each once, in the order named. */
export function soundIds(sketch: Sketch): string[] {
  const ids = [...(sketch.bed !== undefined ? [sketch.bed] : []), ...sketch.beats.flatMap((b) => (b.hit !== undefined ? [b.hit] : []))];
  return [...new Set(ids)];
}

/** From the data and the shelf: each named sound is there, with a source and a licence. */
export function shelfFails(sketch: Sketch, shelf: readonly ShelfEntry[]): string[] {
  const fails: string[] = [];
  for (const id of soundIds(sketch)) {
    const e = shelf.find((s) => s.id === id);
    if (e === undefined) fails.push(`${id} is not on the shelf`);
    else {
      const missing = [...(e.licence.trim() === "" ? ["licence"] : []), ...(e.source.trim() === "" ? ["source"] : [])];
      if (missing.length > 0) fails.push(`${id} is on the shelf with no ${missing.join(" and no ")}`);
    }
  }
  return fails;
}

const db = (x: number): string => (Number.isFinite(x) ? x.toFixed(1) : "-inf");

export async function soundGate(sketch: Sketch, file: string, run: Runner, readShelf: ReadShelf): Promise<GateResult> {
  const fails: string[] = [];
  const unmeasured: string[] = [];
  const ids = soundIds(sketch);
  if (ids.length > 0) {
    try {
      fails.push(...shelfFails(sketch, await readShelf()));
    } catch (e) {
      unmeasured.push(`the shelf was not read: ${why(e)}`);
    }
  }
  let measured = "";
  try {
    const p = await probe(run, file);
    if (p.audio === 0) unmeasured.push("no audio stream: a silent animatic has no loudness to measure");
    else {
      if (p.audio !== 1) fails.push(`${p.audio} audio streams, not 1`);
      const l = await measureLoudness(file, run);
      if (Math.abs(l.lufs - LUFS_TARGET) > LUFS_TOLERANCE + 1e-6) fails.push(`${db(l.lufs)} LUFS, outside ${LUFS_TARGET} +/- ${LUFS_TOLERANCE.toFixed(1)}`);
      if (l.truePeakDb > TRUE_PEAK_MAX_DB + 1e-6) fails.push(`true peak ${db(l.truePeakDb)} dBTP, over ${TRUE_PEAK_MAX_DB.toFixed(1)}`);
      measured = `${db(l.lufs)} LUFS, true peak ${db(l.truePeakDb)} dBTP, 1 audio stream`;
    }
  } catch (e) {
    unmeasured.push(`the sound was not measured: ${why(e)}`);
  }
  return verdict("sound", fails, unmeasured, `${measured}; ${ids.length === 0 ? "no bed or hit named" : `${ids.length} shelf sound${ids.length === 1 ? "" : "s"} with source and licence`}`);
}
