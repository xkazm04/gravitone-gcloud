// THE GATES' ONE WAY OUT OF THE PROCESS: ffmpeg and ffprobe spawned with an argument ARRAY, never a shell (a path
// is a value, not code - the same rule as lib/reel/encode.ts). The runner is a value so a test can hand a gate a
// tool that is not there: a gate whose tool is missing answers `unmeasured`, and that has to be seen happening.

import { spawn } from "node:child_process";

import type { GateName, GateResult } from "../types.ts";

export interface RunOutput {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}
/** Runs `bin` with `args`; resolves whatever the exit code, rejects only when the binary did not start. */
export type Runner = (bin: string, args: readonly string[]) => Promise<RunOutput>;

export const FFMPEG = (): string => process.env["FFMPEG_BIN"]?.trim() || "ffmpeg";
export const FFPROBE = (): string => process.env["FFPROBE_BIN"]?.trim() || "ffprobe";

/** The binary is not on this machine. A gate turns this into `unmeasured`, never into `pass`. */
export class ToolMissing extends Error {
  override readonly name = "ToolMissing";
}

export const spawnRunner: Runner = (bin, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(bin, [...args], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => out.push(c));
    child.stderr.on("data", (c: Buffer) => err.push(c));
    child.on("error", (e) => reject(new ToolMissing(`${bin} did not start: ${e.message}`)));
    child.on("close", (code) => resolve({ code: code ?? -1, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") }));
  });

/** ffmpeg decoding `file` through one filter into nothing; the filter's findings are on stderr. */
export async function ffmpegNull(run: Runner, file: string, filter: readonly string[]): Promise<string> {
  const r = await run(FFMPEG(), ["-hide_banner", "-nostdin", "-nostats", "-i", file, ...filter, "-f", "null", "-"]);
  if (r.code !== 0) throw new Error(`ffmpeg exited ${r.code}: ${lastLine(r.stderr)}`);
  return r.stderr;
}

export interface Probe {
  readonly seconds: number;
  readonly video: readonly { readonly width: number; readonly height: number; readonly fps: number; readonly seconds?: number }[];
  readonly audio: number;
}

/** "30/1" -> 30, "30000/1001" -> 29.97, "0/0" -> NaN. */
export function parseRate(x: string | undefined): number {
  const [n, d] = (x ?? "").split("/").map(Number);
  return n !== undefined && Number.isFinite(n) && d !== undefined && Number.isFinite(d) && d !== 0 ? n / d : Number(x);
}

/** What ffprobe says: the container's length, every video stream's size and rate, how many audio streams. */
export async function probe(run: Runner, file: string): Promise<Probe> {
  const r = await run(FFPROBE(), ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,avg_frame_rate,duration", "-of", "json", file]);
  if (r.code !== 0) throw new Error(`ffprobe exited ${r.code}: ${lastLine(r.stderr)}`);
  const j = JSON.parse(r.stdout) as { format?: { duration?: string }; streams?: { codec_type?: string; width?: number; height?: number; avg_frame_rate?: string; duration?: string }[] };
  const seconds = Number(j.format?.duration);
  if (!Number.isFinite(seconds)) throw new Error("ffprobe reads no duration");
  const streams = j.streams ?? [];
  return {
    seconds,
    video: streams
      .filter((s) => s.codec_type === "video")
      .map((s) => ({ width: s.width ?? 0, height: s.height ?? 0, fps: parseRate(s.avg_frame_rate), ...(Number.isFinite(Number(s.duration)) && s.duration !== undefined ? { seconds: Number(s.duration) } : {}) })),
    audio: streams.filter((s) => s.codec_type === "audio").length,
  };
}

const lastLine = (s: string): string => s.trim().split(/\r?\n/).slice(-1)[0] ?? "";

/** The reason a measure could not run, as one line. */
export const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const result = (gate: GateName, status: GateResult["status"], detail: string): GateResult => ({ gate, status, detail });

/**
 * One gate's answer from its parts: any failure is `fail`; else anything that could not be measured is
 * `unmeasured` (it never rounds up to pass); else `pass` with what was measured.
 */
export function verdict(gate: GateName, fails: readonly string[], unmeasured: readonly string[], pass: string): GateResult {
  if (fails.length > 0) return result(gate, "fail", fails.join("; "));
  if (unmeasured.length > 0) return result(gate, "unmeasured", unmeasured.join("; "));
  return result(gate, "pass", pass);
}

/** Seconds as the work says them: 4.5 -> "4.50 s". */
export const sec = (s: number): string => `${s.toFixed(2)} s`;
