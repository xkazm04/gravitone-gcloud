// A size-bound copy of every finished music video in a folder: the picture re-encoded in two passes to a
// target size, the sound copied packet for packet. The sources are never touched.
//
//   npx tsx pipeline/mv-compact.mts <folder | video.mp4> [--mb 55] [--out <dir>] [--tune animation|film|grain|none] [--parallel 2] [--again] [--json]
//
//   <folder>      every *.mp4 directly in it (an album folder after `music-video run`)
//   --mb N        the target per file in MiB, the "MB" a file manager shows (default 55)
//   --out <dir>   where the copies go (default <folder>/compact); the copy keeps the source's file name
//   --tune        libx264 -tune; `animation` is the default (measured on a printed look, see
//                 lib/sound/mv/compact.ts); a filmed picture wants `film` or `none`
//   --parallel N  files at once (default 2)
//   --again       redo a copy that is already there
//
// No store, no vendor, nothing spent: ffmpeg and ffprobe on PATH. A copy on disk is a finished copy, so a
// rerun resumes. A source already inside the target is reported `already-small` and not re-encoded.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { COMPACT_DEFAULT_MB, compactIsWorthIt, compactPassOne, compactPassTwo, compactVideoKbps } from "../lib/sound/mv/compact.ts";

const argv = process.argv.slice(2);
const flag = (n: string) => { const i = argv.indexOf(n); if (i < 0) return false; argv.splice(i, 1); return true; };
const opt = (n: string) => { const i = argv.indexOf(n); if (i < 0) return undefined; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const JSON_OUT = flag("--json");
const AGAIN = flag("--again");
const mb = Number(opt("--mb") ?? COMPACT_DEFAULT_MB);
const parallel = Math.max(1, Number(opt("--parallel") ?? 2));
const tuneArg = opt("--tune") ?? "animation";
const outArg = opt("--out");
const [target] = argv;
if (!target || !fs.existsSync(target) || !(mb > 0)) {
  console.error("usage: mv-compact.mts <folder | video.mp4> [--mb 55] [--out <dir>] [--tune animation|film|grain|none] [--parallel 2] [--again] [--json]");
  process.exit(2);
}
const tune = tuneArg === "none" ? undefined : tuneArg;
const isDir = fs.statSync(target).isDirectory();
const folder = path.resolve(isDir ? target : path.dirname(target));
const outDir = path.resolve(outArg ?? path.join(folder, "compact"));
if (outDir === folder) { console.error("the copies would overwrite the sources: name another --out"); process.exit(2); }
const sources = isDir
  ? fs.readdirSync(folder).filter((n) => n.toLowerCase().endsWith(".mp4")).sort().map((n) => path.join(folder, n))
  : [path.resolve(target)];
fs.mkdirSync(outDir, { recursive: true });

type Row = { file: string; out: string; state: "done" | "kept" | "already-small" | "failed"; sourceMb: number; outMb?: number; videoKbps?: number; audio?: "identical" | "DIFFERS" | "none"; seconds?: number; error?: string };
const MiB = (bytes: number) => +(bytes / 1048576).toFixed(1);
const probe = (file: string, args: string[]) => spawnSync("ffprobe", ["-v", "error", ...args, "-of", "csv=p=0", file], { encoding: "utf8" }).stdout.trim();
const ffmpeg = (args: string[]) => new Promise<string>((resolve) => {
  const p = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  p.stderr.on("data", (d: Buffer) => { err = (err + d.toString()).slice(-4000); });
  p.on("close", (code) => resolve(code === 0 ? "" : err || `ffmpeg exited ${code}`));
  p.on("error", (e) => resolve(String(e)));
});
/** The audio stream's packets, hashed: the same hash on both files is the same sound, bit for bit. */
const audioHash = (file: string) => spawnSync("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-c", "copy", "-f", "md5", "-"], { encoding: "utf8" }).stdout.trim();

async function one(src: string): Promise<Row> {
  const out = path.join(outDir, path.basename(src));
  const sourceBytes = fs.statSync(src).size;
  const row: Row = { file: src, out, state: "done", sourceMb: MiB(sourceBytes) };
  if (!compactIsWorthIt(sourceBytes, mb)) return { ...row, state: "already-small" };
  if (!AGAIN && fs.existsSync(out) && fs.statSync(out).size > 0) return { ...row, state: "kept", outMb: MiB(fs.statSync(out).size) };
  const durationS = Number(probe(src, ["-show_entries", "format=duration"]));
  const audioBps = Number(probe(src, ["-select_streams", "a:0", "-show_entries", "stream=bit_rate"]) || 0);
  if (!(durationS > 0)) return { ...row, state: "failed", error: "ffprobe gave no duration" };
  const videoKbps = compactVideoKbps(mb, durationS, audioBps);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "mv-compact-"));
  const pass = { src, out: `${out}.part`, passlog: path.join(work, "pass"), videoKbps, ...(tune ? { tune } : {}) };
  const t0 = Date.now();
  const failed = (await ffmpeg(compactPassOne(pass))) || (await ffmpeg(compactPassTwo(pass)));
  if (failed) return { ...row, state: "failed", videoKbps, error: failed.trim().split("\n").at(-1) ?? failed };
  fs.renameSync(pass.out, out);
  const a = audioBps > 0 ? audioHash(src) : "";
  return { ...row, outMb: MiB(fs.statSync(out).size), videoKbps, audio: !a ? "none" : a === audioHash(out) ? "identical" : "DIFFERS", seconds: Math.round((Date.now() - t0) / 1000) };
}

const rows: Row[] = [];
const queue = [...sources];
await Promise.all(Array.from({ length: Math.min(parallel, queue.length) }, async () => {
  for (let src = queue.shift(); src; src = queue.shift()) {
    const row = await one(src);
    rows.push(row);
    console.error(`[${rows.length}/${sources.length}] ${path.basename(src)}: ${row.state}${row.outMb ? ` ${row.sourceMb} -> ${row.outMb} MiB` : ""}${row.audio ? `, audio ${row.audio}` : ""}${row.error ? ` - ${row.error}` : ""}`);
  }
}));
rows.sort((a, b) => a.file.localeCompare(b.file));
const bad = rows.filter((r) => r.state === "failed" || r.audio === "DIFFERS").length;
if (JSON_OUT) console.log(JSON.stringify({ outDir, targetMb: mb, tune: tune ?? null, rows }, null, 1));
else for (const r of rows) console.log(`${r.state.padEnd(13)} ${String(r.sourceMb).padStart(6)} -> ${String(r.outMb ?? "").padStart(5)} MiB  ${r.audio ?? ""}  ${r.out}`);
process.exit(bad ? 1 : 0);
