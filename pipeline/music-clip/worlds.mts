// Several art styles ("worlds") in one film: the shared plan and the join (pipeline/music-clip/WORLDS-PROMPT.md).
//   npx tsx pipeline/music-clip/worlds.mts plan <folder> <worlds.json>
//   npx tsx pipeline/music-clip/worlds.mts assemble <folder> <out.mp4> [--allow-missing]
// <folder> is the track folder (the one holding the master and music-clip/).
//
// plan      reads music-clip/timeline.json and a hand-written worlds.json (segments by bar, joins, lyric times) and
//           writes music-clip/film/plan.json: every segment boundary snapped to the OUTPUT frame grid, so the
//           segments tile the track exactly however many builders render them (a boundary kept in seconds drifts a
//           frame per join). A plan whose segments do not tile is refused.
// assemble  refuses a segment whose frame count is not the plan's, stream-copies the pictures in order and encodes
//           the sound ONCE from the master over the whole film (per-segment audio leaves a seam on every cut). The
//           master is the lossless file whose sha1 the timeline was measured on: an album folder holds many.
//           A copy is allowed only when every part's probed stream (codec, profile, size, pixel format, rate, time
//           base, parameter sets) agrees: otherwise the parts are scaled to the plan's size and encoded once. The
//           joined film is then measured against the plan - frames, picture length, sound length, size - and refused
//           on a miss (a copy join of a 1280x704 part into an 832x448 film exits 0 with 248 frames at the wrong size).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

type Timeline = { fps: number; beats: { t: number; downbeat: boolean }[]; intensity: number[]; tempo: { bpmGlobal: number }; track: { durationS: number; sha1: string } };
type SegmentSpec = { id: string; world: string; bars: [number, number | "end"]; in: string; out: string };
/** `fromOffset` is in frames from the first frame of `atSegment`: negative for a pre-roll the host shows before the cut. */
type JoinSpec = { id: string; atSegment: string; host: string; guest: string; fromOffset: number; count: number; what: string };
type WorldsSpec = { title: string; fps?: number; width?: number; height?: number; segments: SegmentSpec[]; joins?: JoinSpec[]; arcs?: [string, number, number | "end"][]; lyrics?: unknown[]; note?: string };
type PlanSegment = { id: string; world: string; firstBar: number; lastBar: number; startS: number; endS: number; frames: number; handshakeIn: string; handshakeOut: string; out: string };
type Plan = { fps: number; width: number; height: number; durationS: number; totalFrames: number; segments: PlanSegment[] };

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function readJson<T>(file: string): T {
  if (!fs.existsSync(file)) fail(`missing ${file}`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

function plan(folder: string, specFile: string): void {
  const clip = path.join(folder, "music-clip");
  const tl = readJson<Timeline>(path.join(clip, "timeline.json"));
  const spec = readJson<WorldsSpec>(specFile);
  const fps = spec.fps ?? 30;
  const duration = tl.track.durationS;
  const total = Math.round(duration * fps);
  const down = tl.beats.filter((b) => b.downbeat).map((b) => b.t);
  // bar b (1-based) opens at its downbeat; bar 1 opens the track, "end" closes it
  const barT = (b: number | "end"): number => (b === "end" || b > down.length ? duration : b <= 1 ? 0 : (down[b - 1] as number));
  const frameOf = (t: number): number => Math.min(total, Math.round(t * fps));
  const lastBarOf = (b: number | "end"): number => (b === "end" ? down.length : b - 1);

  const segments: PlanSegment[] = spec.segments.map((s) => {
    const f0 = frameOf(barT(s.bars[0])), f1 = frameOf(barT(s.bars[1]));
    return { id: s.id, world: s.world, firstBar: s.bars[0], lastBar: lastBarOf(s.bars[1]), startS: f0 / fps, endS: f1 / fps, frames: f1 - f0, handshakeIn: s.in, handshakeOut: s.out, out: `film/segments/${s.id}.mp4` };
  });
  const problems: string[] = [];
  let at = 0;
  for (const s of segments) {
    const f0 = Math.round(s.startS * fps);
    if (f0 !== at) problems.push(`${s.id} starts at frame ${f0}, the film is at frame ${at}`);
    if (s.frames <= 0) problems.push(`${s.id} holds ${s.frames} frames`);
    at = f0 + s.frames;
  }
  if (at !== total) problems.push(`the segments end at frame ${at} of ${total}`);
  const firstFrame = new Map(segments.map((s) => [s.id, Math.round(s.startS * fps)]));
  const joins = (spec.joins ?? []).map((j) => {
    const atFrame = firstFrame.get(j.atSegment);
    if (atFrame === undefined) { problems.push(`join ${j.id}: no segment ${j.atSegment}`); return undefined; }
    const g0 = atFrame + j.fromOffset, g1 = g0 + j.count - 1;
    if (g0 < 0 || g1 >= total || j.count < 1) problems.push(`join ${j.id}: guest frames ${g0}-${g1} fall outside the film`);
    return { id: j.id, atS: atFrame / fps, atFrame, host: j.host, guest: j.guest, guestFrames: { fromFrame: g0, toFrame: g1, count: j.count, fromS: g0 / fps, toS: g1 / fps }, dir: `film/handles/${j.id}/`, what: j.what };
  });
  if (problems.length) fail(problems.join("\n"));

  const mean = (a: number, z: number): number => {
    let sum = 0, n = 0;
    for (let i = Math.round(a * tl.fps); i < Math.round(z * tl.fps) && i < tl.intensity.length; i++) { sum += tl.intensity[i] as number; n++; }
    return n ? Number((sum / n).toFixed(2)) : 0;
  };
  const arcs = (spec.arcs ?? []).map(([name, b0, b1]) => ({ name, firstBar: b0, lastBar: lastBarOf(b1), startS: Number(barT(b0).toFixed(3)), endS: Number(barT(b1).toFixed(3)), intensity: mean(barT(b0), barT(b1)) }));
  const bars = down.map((t, i) => ({ bar: i + 1, startS: Number((i === 0 ? 0 : t).toFixed(3)) }));
  const out = {
    v: 1, title: spec.title, fps, width: spec.width ?? 1920, height: spec.height ?? 1080, durationS: duration, totalFrames: total, bpm: tl.tempo.bpmGlobal,
    note: spec.note ?? "Times are seconds on the track clock. Segment startS/endS are frame-snapped and tile the track exactly; render each over exactly [startS, endS].",
    handleFormat: "Each guest writes <dir>/manifest.json = { join, fps, frames: [ { frame: <global frame>, t: <frame/fps>, file: 'f<frame>.png' } ] } and the PNGs beside it, one per global frame in guestFrames, drawn by the guest's own scene at t = frame/fps through its own post chain.",
    segments, joins, arcs, bars, lyrics: spec.lyrics ?? [],
  };
  fs.mkdirSync(path.join(clip, "film", "segments"), { recursive: true });
  fs.mkdirSync(path.join(clip, "film", "handles"), { recursive: true });
  fs.writeFileSync(path.join(clip, "film", "plan.json"), JSON.stringify(out, null, 1));
  for (const s of segments) console.log(`${s.id}  bars ${s.firstBar}-${s.lastBar}  ${s.startS.toFixed(4)}-${s.endS.toFixed(4)}  ${s.frames}f`);
  console.log(`${total} frames, ${segments.length} segments, ${joins.length} joins`);
}

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) fail(r.stderr || r.stdout || `${cmd} failed`);
  return r.stdout.trim();
}

function assemble(folder: string, outFile: string, allowMissing: boolean): void {
  const clip = path.join(folder, "music-clip");
  const film = path.join(clip, "film");
  const p = readJson<Plan>(path.join(film, "plan.json"));
  const want = readJson<Timeline>(path.join(clip, "timeline.json")).track.sha1;
  const masters = fs.readdirSync(folder).filter((f) => /\.(wav|flac)$/i.test(f)).filter((f) => createHash("sha1").update(fs.readFileSync(path.join(folder, f))).digest("hex") === want);
  if (masters.length !== 1) fail(`expected one lossless master with sha1 ${want} in ${folder}, found ${masters.length}`);
  console.log(`master: ${masters[0]}`);

  const tmp = path.join(film, "segments", "_join");
  fs.mkdirSync(tmp, { recursive: true });
  const parts: string[] = [];
  const problems: string[] = [];
  for (const s of p.segments) {
    const file = path.join(clip, s.out);
    if (!fs.existsSync(file)) {
      if (!allowMissing) { problems.push(`missing ${s.out}`); continue; }
      // a rough cut only: a grey card of the right length stands in
      const card = path.join(tmp, `${s.id}.card.mp4`);
      run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", `color=c=0x303038:s=${p.width}x${p.height}:r=${p.fps}`, "-frames:v", String(s.frames), "-c:v", "libx264", "-pix_fmt", "yuv420p", card]);
      parts.push(card);
      console.log(`${s.id}: CARD ${s.frames}f`);
      continue;
    }
    const n = Number(run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", file]));
    if (n !== s.frames) { problems.push(`${s.id}: ${n} frames, the plan says ${s.frames}`); continue; }
    const picture = path.join(tmp, `${s.id}.v.mp4`);
    run("ffmpeg", ["-y", "-v", "error", "-i", file, "-an", "-c:v", "copy", picture]);
    parts.push(picture);
    console.log(`${s.id}: ${n}f ok`);
  }
  if (problems.length) fail(problems.join("\n"));
  const list = path.join(tmp, "list.txt");
  fs.writeFileSync(list, parts.map((f) => `file '${f.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
  // a copy join writes every part under the first part's stream description: it is allowed only when the probes agree
  // (a card is x264 and the renders are NVENC, so a card always differs); otherwise conform and encode once
  const shape = (f: string): string => run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_data_hash", "sha256", "-show_entries", "stream=codec_name,profile,width,height,pix_fmt,r_frame_rate,time_base,extradata_hash", "-of", "csv=p=0", f]);
  const shapes = parts.map(shape);
  const mixed = parts.some((f) => f.endsWith(".card.mp4")) || new Set(shapes).size > 1;
  if (mixed && !parts.some((f) => f.endsWith(".card.mp4"))) console.log(`parts differ, encoding once:\n  ${[...new Set(shapes)].join("\n  ")}`);
  const conform = `scale=${p.width}:${p.height}:force_original_aspect_ratio=decrease,pad=${p.width}:${p.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${p.fps}`;
  const video = mixed ? ["-vf", conform, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(p.fps)] : ["-c:v", "copy"];
  const out = path.resolve(outFile);
  run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-i", path.join(folder, masters[0] as string), "-map", "0:v", "-map", "1:a", ...video, "-c:a", "aac", "-b:a", "384k", "-t", String(p.durationS), "-movflags", "+faststart", out]);
  console.log(run("ffprobe", ["-v", "error", "-show_entries", "format=duration,size:stream=codec_name,nb_frames", "-of", "default=nw=1", out]));
  const miss = filmMismatch(p, run("ffprobe", ["-v", "error", "-count_packets", "-show_entries", "stream=codec_type,width,height,duration,nb_read_packets", "-of", "json", out]));
  if (miss.length) fail(`${out} does not match its plan:\n${miss.join("\n")}`);
  fs.rmSync(tmp, { recursive: true, force: true });
}

/** The joined film against its plan, from ffprobe's JSON: frames exact, picture and sound each within one frame, one size. */
export function filmMismatch(p: Pick<Plan, "fps" | "width" | "height" | "durationS" | "totalFrames">, json: string): string[] {
  type S = { codec_type?: string; width?: number; height?: number; duration?: string; nb_read_packets?: string };
  const streams = (JSON.parse(json) as { streams?: S[] }).streams ?? [];
  const v = streams.find((s) => s.codec_type === "video"), a = streams.find((s) => s.codec_type === "audio");
  const frame = 1 / p.fps, miss: string[] = [];
  const len = (s: S | undefined, what: string): void => {
    const d = Number(s?.duration);
    if (!Number.isFinite(d)) miss.push(`${what} length unmeasured`);
    else if (Math.abs(d - p.durationS) > frame) miss.push(`${what} runs ${d.toFixed(3)} s, the plan ${p.durationS.toFixed(3)} s`);
  };
  const n = Number(v?.nb_read_packets);
  if (n !== p.totalFrames) miss.push(`picture holds ${Number.isFinite(n) ? n : "unmeasured"} frames, the plan ${p.totalFrames}`);
  len(v, "picture");
  len(a, "sound");
  if (v?.width !== p.width || v?.height !== p.height) miss.push(`picture is ${v?.width}x${v?.height}, the plan ${p.width}x${p.height}`);
  return miss;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [verb, folder, arg, flag] = process.argv.slice(2);
  if (verb === "plan" && folder && arg) plan(path.resolve(folder), path.resolve(arg));
  else if (verb === "assemble" && folder && arg) assemble(path.resolve(folder), arg, flag === "--allow-missing");
  else {
    console.error("usage: worlds.mts plan <folder> <worlds.json> | assemble <folder> <out.mp4> [--allow-missing]");
    process.exit(2);
  }
}
