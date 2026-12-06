// THE MIX - placed sounds summed, levelled to -14 LUFS, written as a 48 kHz stereo WAV (spark robot-repertory WP2).
//
// ffmpeg is spawned with an argument ARRAY, never through a shell: a path is a value, not code.
//
// TWO PASSES OF `loudnorm`, AND WHY. One pass is the filter's DYNAMIC mode: it rides the gain with a 3 s
// look-ahead, which on a 6 s sketch is half the piece - it pumps the gaps between tones and lands wherever its
// window happened to settle. So the sum is written once (float, so a hot sum does not clip on the way), measured
// by loudnorm's own first pass, and the second pass is given those measurements with `linear=true`: one gain for
// the whole piece. A sum whose peaks would then cross the ceiling (a sparse sketch: two clanks and a short line
// are loud in peak and quiet in loudness) is held under it by a limiter BEFORE that measurement, so the linear
// pass still fits; see `levelled`.
//
// THE NUMBERS RETURNED ARE OF THE WRITTEN FILE, by a different meter than the one that made it: ffmpeg's
// `ebur128=peak=true` summary (the EBU R128 meter filter), not loudnorm's own report of what it thinks it wrote.
// `measureFile` of lib/audio/sidecar.ts was not used: it is the door to a Python sidecar (pedalboard,
// pyloudnorm) and imports the audio lane's domain packages; this lane promises only ffmpeg on PATH.
//
// SILENCE. Zero tracks, or tracks that sum to nothing, is `seconds` of digital silence and its loudness is
// UNMEASURED: no meter has a number for it. The record carries `silent: true` and the two floors the meter
// itself prints for nothing (SILENT_LUFS, SILENT_PEAK_DB) so a reader never meets NaN or -Infinity in JSON.
// A caller that gates on loudness reads `silent` first and answers `unmeasured`.
//
// SHORT MATERIAL, MEASURED 2026-12-06 (tests/next-server/rep-sound.test.ts prints these every run): tones + two
// hits land on -14.0 LUFS at 20 s and -13.9 at 6 s; a 6 s line alone -13.8; two hits alone in 6 s -13.6 (the
// limiter path). loudnorm's first pass and the R128 meter disagree by up to 0.4 LU when most of a short file
// is gaps, so +/- 0.5 LU holds at 6 s and +/- 0.1 only from about 20 s.
//
// A MONO SOURCE is spread to both sides at -3 dB each (ffmpeg's rematrix keeps the power, not the peak): its
// loudness is unchanged in the stereo sum and its sample peak reads 3 dB lower than in the mono file.

import { spawn } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { RepError, type Track } from "./types.ts";

export const MIX_LUFS = -14;
export const MIX_TRUE_PEAK_DB = -1.5;
export const MIX_RATE = 48_000;
/** What the R128 meter prints for a file it could not gate: the absolute gate's floor. Not a loudness. */
export const SILENT_LUFS = -70;
/** The floor reported for a file with no sample above zero. Not a peak. */
export const SILENT_PEAK_DB = -120;

const FFMPEG = (): string => process.env["FFMPEG_BIN"]?.trim() || "ffmpeg";
const FFPROBE = (): string => process.env["FFPROBE_BIN"]?.trim() || "ffprobe";

/** Runs a binary to its end; resolves its stdout and stderr, rejects with the last lines it said. */
export function run(bin: string, args: readonly string[]): Promise<{ readonly stdout: string; readonly stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, [...args], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString("utf8")));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString("utf8")));
    child.on("error", (e) => reject(new RepError(`${bin} did not start: ${e.message}`)));
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new RepError(`${bin} exited ${String(code)}: ${stderr.trim().split(/\r?\n/).slice(-3).join(" | ")}`));
    });
  });
}
export const ffmpeg = (args: readonly string[]): Promise<{ readonly stdout: string; readonly stderr: string }> => run(FFMPEG(), ["-hide_banner", "-nostats", "-nostdin", "-y", ...args]);

export interface Loudness {
  readonly lufs: number;
  readonly peakDb: number;
  /** True when the meter had nothing to gate: `lufs` and `peakDb` are then the floors, not measurements. */
  readonly silent: boolean;
}

/**
 * Integrated loudness and true peak of a file, by the `ebur128` meter. `padS` appends silence before metering:
 * the meter gates in 400 ms blocks, so a 90 ms relay click alone fills no block and reads as nothing.
 */
export async function measureLoudness(file: string, padS = 0): Promise<Loudness> {
  const chain = `${padS > 0 ? `apad=pad_dur=${String(padS)},` : ""}ebur128=peak=true`;
  const { stderr } = await ffmpeg(["-i", file, "-af", chain, "-f", "null", "-"]);
  const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
  const i = /I:\s*(-?[\d.]+|-?inf|nan) LUFS/.exec(summary)?.[1];
  const p = /Peak:\s*(-?[\d.]+|-?inf|nan) dBFS/.exec(summary)?.[1];
  if (i === undefined || p === undefined) throw new RepError(`${file}: the loudness meter printed no summary.`);
  const lufs = Number(i);
  const peakDb = Number(p);
  if (!Number.isFinite(lufs) || !Number.isFinite(peakDb) || lufs <= SILENT_LUFS) return { lufs: SILENT_LUFS, peakDb: Number.isFinite(peakDb) ? Math.max(peakDb, SILENT_PEAK_DB) : SILENT_PEAK_DB, silent: true };
  return { lufs, peakDb, silent: false };
}

/** A media file's length in seconds, by ffprobe; `stream` narrows it to the first video (`v`) or audio (`a`) stream. */
export async function secondsOf(file: string, stream?: "v" | "a"): Promise<number> {
  const entries = stream === undefined ? "format=duration" : "stream=duration";
  const { stdout } = await run(FFPROBE(), ["-v", "error", ...(stream === undefined ? [] : ["-select_streams", `${stream}:0`]), "-show_entries", entries, "-of", "default=nw=1:nk=1", file]);
  const seconds = Number(stdout.trim().split(/\r?\n/)[0]);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new RepError(`${file}: ffprobe reads no duration.`);
  return seconds;
}

interface FirstPass {
  readonly i: string;
  readonly tp: string;
  readonly lra: string;
  readonly thresh: string;
}

/** loudnorm's first pass over `file` (through `pre`, a filter chain ending in a comma, or ""). Undefined = nothing to measure. */
async function firstPass(file: string, pre: string): Promise<FirstPass | undefined> {
  const { stderr } = await ffmpeg(["-i", file, "-af", `${pre}${NORM}:print_format=json`, "-f", "null", "-"]);
  const at = stderr.lastIndexOf("{");
  const end = stderr.lastIndexOf("}");
  if (at === -1 || end < at) throw new RepError(`${file}: loudnorm printed no measurement.`);
  const m = JSON.parse(stderr.slice(at, end + 1)) as Record<string, string>;
  const [i, tp, lra, thresh] = [m["input_i"], m["input_tp"], m["input_lra"], m["input_thresh"]];
  if (i === undefined || tp === undefined || lra === undefined || thresh === undefined) throw new RepError(`${file}: loudnorm's measurement is missing a field.`);
  if (![i, tp, lra, thresh].every((v) => Number.isFinite(Number(v))) || Number(i) <= SILENT_LUFS) return undefined;
  return { i, tp, lra, thresh };
}

const db = (x: number): number => 10 ** (x / 20);
// LRA is not a target here: loudnorm leaves its linear mode when the piece's range is wider than the LRA it
// was asked for, and a sketch (a line, a gap, a clank) is wide. 50 is the filter's maximum.
const NORM = `loudnorm=I=${String(MIX_LUFS)}:TP=${String(MIX_TRUE_PEAK_DB)}:LRA=50`;

/** How far over the ceiling the one gain may put the peaks before the sum counts as sparse. */
const SPARSE_OVER_DB = 6;

/**
 * The filter chain that takes the float sum to MIX_LUFS under MIX_TRUE_PEAK_DB with ONE gain.
 * When the linear gain alone would put the peak over the ceiling, the gain is applied and the sum limited
 * under the ceiling, then measured again: a limiter lowers loudness a little, so the remaining gain is
 * recomputed against what the limiter left, and each round limits 0.4 dB lower to make room for it.
 */
async function levelled(sum: string): Promise<string | undefined> {
  let pre = "";
  let applied = 0;
  let toCeiling = "";
  for (let round = 0; ; round++) {
    const m = await firstPass(sum, pre);
    if (m === undefined) return undefined;
    const gain = MIX_LUFS - Number(m.i);
    // A SPARSE sum (a few hits and nothing under them) cannot be brought to MIX_LUFS: the gain would put its peaks
    // far over the ceiling and the limiter would flatten every hit (measured 2026-12-06: two hits-only sketches left
    // the AAC encode at -0.2 and +0.4 dBTP). Past SPARSE_OVER_DB the sum is taken to the ceiling and no further; it
    // is then quieter than MIX_LUFS, and the sound gate says so.
    if (round === 0) toCeiling = `volume=${(MIX_TRUE_PEAK_DB - 1 - Number(m.tp)).toFixed(2)}dB`;
    if (round === 0 && Number(m.tp) + gain > MIX_TRUE_PEAK_DB + SPARSE_OVER_DB) return toCeiling;
    // The one gain is applied as a plain `volume`: loudnorm's second pass, asked for linear mode, left a sparse sum
    // at +0.4 dBTP (measured 2026-12-06) - it had gone dynamic without saying so.
    const second = `${pre}volume=${gain.toFixed(2)}dB`;
    if (Number(m.tp) + gain <= MIX_TRUE_PEAK_DB - 0.05) return second;
    // Three rounds of limiting that still leave the peak over: loudnorm's dynamic mode did NOT hold the ceiling
    // (measured: +0.4 dBTP in the written WAV), so the sum goes to the ceiling instead and stays quieter.
    if (round === 3) return toCeiling;
    applied += gain;
    // The limiter holds SAMPLE peaks and the ceiling is a TRUE peak: it starts 0.5 dB inside.
    const limit = db(MIX_TRUE_PEAK_DB - 0.5 - round * 0.4);
    pre = `volume=${applied.toFixed(2)}dB,alimiter=limit=${limit.toFixed(6)}:level=false:attack=2:release=40,`;
  }
}

const WAV_OUT = ["-ar", String(MIX_RATE), "-ac", "2", "-c:a", "pcm_s16le"] as const;

/**
 * Tracks placed at their offsets, summed, levelled to MIX_LUFS, written as a 48 kHz stereo WAV `seconds` long.
 * Returns the loudness of the written file; for silence see the header (`silent: true`, the floors).
 */
export async function mixTracks(tracks: readonly Track[], seconds: number, out: string): Promise<{ readonly lufs: number; readonly peakDb: number; readonly silent: boolean }> {
  if (!Number.isFinite(seconds) || seconds <= 0) throw new RepError(`a mix ${String(seconds)} s long cannot be written.`);
  for (const t of tracks) if (!Number.isFinite(t.startS) || t.startS < 0) throw new RepError(`${t.file} starts at ${String(t.startS)} s; a track starts at 0 or later.`);
  await mkdir(path.dirname(out), { recursive: true });
  const samples = Math.round(seconds * MIX_RATE);
  const silence = ["-f", "lavfi", "-i", `anullsrc=r=${String(MIX_RATE)}:cl=stereo`] as const;
  const exact = `atrim=end_sample=${String(samples)}`;
  const writeSilence = async (): Promise<{ lufs: number; peakDb: number; silent: boolean }> => {
    await ffmpeg([...silence, "-af", exact, ...WAV_OUT, out]);
    return { lufs: SILENT_LUFS, peakDb: SILENT_PEAK_DB, silent: true };
  };
  if (tracks.length === 0) return writeSilence();

  const tmp = await mkdtemp(path.join(os.tmpdir(), "rep-mix-"));
  try {
    const sum = path.join(tmp, "sum.wav");
    // Input 0 is the bed of silence that fixes the length: `duration=first` ends the sum where it ends.
    const legs = tracks.map((t, k) => `[${String(k + 1)}:a]aresample=${String(MIX_RATE)},aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${String(t.gainDb ?? 0)}dB,adelay=${String(Math.round(t.startS * 1000))}:all=1[t${String(k)}]`);
    const graph = [`[0:a]${exact}[base]`, ...legs, `[base]${tracks.map((_, k) => `[t${String(k)}]`).join("")}amix=inputs=${String(tracks.length + 1)}:normalize=0:duration=first[sum]`].join(";");
    await ffmpeg([...silence, ...tracks.flatMap((t) => ["-i", t.file]), "-filter_complex", graph, "-map", "[sum]", "-ar", String(MIX_RATE), "-c:a", "pcm_f32le", sum]);
    const chain = await levelled(sum);
    if (chain === undefined) return await writeSilence();
    // loudnorm resamples to 192 kHz inside; the trim after it puts the file back on the exact sample count.
    await ffmpeg(["-i", sum, "-af", `${chain},aresample=${String(MIX_RATE)},apad,${exact}`, ...WAV_OUT, out]);
    const got = await measureLoudness(out);
    if (got.peakDb <= MIX_TRUE_PEAK_DB) return got;
    // THE CEILING IS HELD BY MEASURING THE WRITTEN FILE. The chain's own arithmetic said -1.6 dBTP for a sparse
    // hits-only sum and the file read +0.4 (2026-12-06): the limiter's peaks in the last run were not the ones the
    // measuring pass saw. What is over is taken down by exactly that much, as one gain; the mix is then quieter
    // than MIX_LUFS and the sound gate says so.
    const safe = path.join(tmp, "safe.wav");
    await ffmpeg(["-i", out, "-af", `volume=${(MIX_TRUE_PEAK_DB - got.peakDb - 0.1).toFixed(2)}dB`, ...WAV_OUT, safe]);
    await copyFile(safe, out);
    return await measureLoudness(out);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** The picture of `video` with `wav` as its only sound, written to `out` (video stream copied). */
export async function muxSound(video: string, wav: string, out: string): Promise<void> {
  await mkdir(path.dirname(out), { recursive: true });
  // No `-shortest`: the WAV was cut to the sketch's length, and `-shortest` would let AAC's frame padding or a
  // rounding of the picture's last frame decide the length instead.
  await ffmpeg(["-i", video, "-i", wav, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out]);
}
