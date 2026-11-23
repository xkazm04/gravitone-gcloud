// THE HEADLESS EXPORT KERNEL — what every local render shares. Server-only.
//
// Factored out of lib/musicVideoExport.ts (card frames-score-cut-B) WITHOUT a
// behaviour change, so the Cut's animatic export (lib/cutExport.ts) and the
// music-video export stand on one copy of each of these:
//
//   posture      a render spawns ffmpeg (and, for the music video, Chromium);
//                `canSpawnLocalBinaries()` (lib/deployment.ts) answers whether
//                this process may, and the refusal names the posture.
//   browser      headless Chromium, with a launch failure turned into the one
//                remedy that fixes it.
//   scratch      a temp work dir per export, removed whether the export lands
//                or not.
//   encoder      h264_nvenc first, libx264 when NVENC cannot start — and the
//                fallback is LOGGED, because a silent one hides a driver
//                regression behind "it worked anyway".
//   landing      written under `<id>.partial.mp4`, a name no listing accepts
//                (lib/publish/exports.ts lists `<id>.mp4`), then renamed in one
//                directory, which is atomic. The sidecar lands BEFORE the
//                rename, so a listed export never lacks the record that says
//                whose it is.
//
// Every comment that explains a choice below was moved here from
// musicVideoExport.ts with the code it explains.

import { execFile } from "node:child_process";
import { mkdtemp, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { chromium, type Browser } from "playwright";

import { errorMessage } from "@gt/domain/errors";
import { canSpawnLocalBinaries, describePosture, localPosture } from "../deployment";

export const run = promisify(execFile);

export class ExportError extends Error {
  constructor(message: string, readonly code: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ExportError";
  }
}

/** The code a tool that ran and failed (ffmpeg exiting non-zero on valid input, a spawn that
 *  never started) carries: the job worker retries it, where a bad request or a refused posture
 *  is the job's own sentence and retrying changes nothing. */
export const TOOL_FAILED = "tool-failed";

/** What a tool said last. Node's own message for a failed child is "Command failed: <file>
 *  <every arg>" then stderr: the argument list comes first, so a bounded slice of it kept the
 *  command and cut the reason away. The reason is the tail of stderr, bounded here. */
export const TOOL_TAIL = { lines: 12, chars: 1200 } as const;

export function tailOf(text: string): string {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l !== "");
  const tail = lines.slice(-TOOL_TAIL.lines).join("\n");
  return tail.length > TOOL_TAIL.chars ? tail.slice(tail.length - TOOL_TAIL.chars) : tail;
}

/** The last line a tool said: the one-line reason a canned sentence can carry. A tool failure
 *  already is its own tail; any other error is read through its message. */
export function saidOf(e: unknown): string {
  const t = tailOf(e instanceof Error ? e.message : String(e));
  return t.split("\n").at(-1) ?? "";
}

type Spawn = Error & { code?: number | string; signal?: string | null; stderr?: unknown };

/** Run ffmpeg or ffprobe. A failure is an ExportError(TOOL_FAILED) whose message is what the
 *  tool said (the tail of its stderr), never the argument list; the child's own error rides as
 *  `cause`, so nothing is lost for the log. */
export async function runTool(tool: "ffmpeg" | "ffprobe", args: string[], opts: { maxBuffer?: number } = {}): Promise<{ stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await run(tool, args, { maxBuffer: opts.maxBuffer ?? 1 << 26 });
    return { stdout: String(stdout), stderr: String(stderr) };
  } catch (e) {
    const x = e as Spawn;
    const said = tailOf(typeof x.stderr === "string" ? x.stderr : "");
    const how =
      typeof x.code === "string"
        ? `${tool} could not run (${x.code})`
        : x.signal
          ? `${tool} was killed by ${x.signal}`
          : `${tool} exited ${String(x.code)}`;
    throw new ExportError(said === "" ? how : `${how}:\n${said}`, TOOL_FAILED, { cause: e });
  }
}

/** A media file's duration in seconds as ffprobe reads it, or null when it cannot: the length
 *  of what was DELIVERED, set beside the length that was planned. */
export async function probeDurationS(file: string): Promise<number | null> {
  try {
    const { stdout } = await runTool("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file]);
    const n = Number.parseFloat(stdout.trim());
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export type Encoder = "h264_nvenc" | "libx264";

/** Refuse, naming the posture, when this process may not spawn local
 *  binaries. `lead` says what the caller needed to spawn. */
export function assertCanSpawn(lead: string): void {
  if (!canSpawnLocalBinaries()) {
    throw new ExportError(`${lead}, and it cannot: ${describePosture(localPosture())}.`, "local-binaries-forbidden");
  }
}

export async function launchHeadless(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true });
  } catch (e) {
    throw new ExportError(
      `Headless Chromium failed to launch: ${errorMessage(e)}. ` +
        `Run "npx playwright install chromium" on this machine.`,
      "playwright-launch-failed",
    );
  }
}

/** A fresh scratch directory under the OS temp dir. */
export function makeWorkDir(prefix: string): Promise<string> {
  return mkdtemp(path.join(tmpdir(), prefix));
}

/** ffmpeg's video-codec arguments per encoder. */
export function videoArgs(encoder: Encoder): string[] {
  return encoder === "h264_nvenc"
    ? ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "19", "-b:v", "0"]
    : ["-c:v", "libx264", "-preset", "medium", "-crf", "18"];
}

/**
 * Run one encode with NVENC, falling back to libx264 once.
 *
 * NVENC can fail to init for reasons that have nothing to do with the encode
 * itself (driver mismatch, another process holding the session the
 * consumer-grade NVENC concurrency cap allows) — fall back to the software
 * encoder rather than failing the whole export, and SAY which one actually ran.
 * The original failure still goes to the server log under `logTag`.
 */
export async function withEncoderFallback(logTag: string, encode: (encoder: Encoder) => Promise<void>): Promise<Encoder> {
  try {
    await encode("h264_nvenc");
    return "h264_nvenc";
  } catch (e) {
    console.warn(`[${logTag}] h264_nvenc failed, falling back to libx264:`, errorMessage(e));
    await encode("libx264");
    return "libx264";
  }
}

/** Where an export is encoded before it is landed: a name no listing accepts,
 *  keeping the extension ffmpeg infers the container from. */
export const partialPath = (root: string, id: string) => path.join(root, `${id}.partial.mp4`);

/** Write the `<id>.json` sidecar (when there is one), then rename the partial
 *  file to `finalPath`. Returns the landed size. */
export async function landExport(opts: {
  root: string;
  id: string;
  finalPath: string;
  sidecar?: unknown;
}): Promise<{ sizeBytes: number }> {
  const { root, id, finalPath, sidecar } = opts;
  if (sidecar !== undefined) {
    await writeFile(path.join(root, `${id}.json`), JSON.stringify(sidecar, null, 2));
  }
  await rename(partialPath(root, id), finalPath);
  const st = await stat(finalPath);
  return { sizeBytes: st.size };
}

/** The `finally` every export runs: close the browser, drop the scratch dir,
 *  and remove a partial file a dead encode left (a no-op after a landing). */
export async function cleanUpExport(opts: { browser?: Browser; workDir: string; root: string; id: string }): Promise<void> {
  await opts.browser?.close().catch(() => {});
  await rm(opts.workDir, { recursive: true, force: true }).catch(() => {});
  await rm(partialPath(opts.root, opts.id), { force: true }).catch(() => {});
}
