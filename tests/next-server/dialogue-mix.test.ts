// THE DUB LAY'S DIALOGUE MIX (lib/cut/dialogueMix.ts): arm d of the registry's shift-replica-dialogue-el-dub-r2, the
// operator's pick of 2026-11-19, as a pure graph. Held here:
//
//   1. the graph for a two-line fixture with a bed, verbatim (a stage that moves is a change someone heard);
//   2. arm d's own numbers out of the stage functions (per-line gain, pan, expected L-R);
//   3. the room impulse: deterministic, 8 ms pre-delay, peak 1;
//   and, rendered on signals ffmpeg lavfi makes here:
//   4. a panned line's L-R within 0.1 dB of 20·log10(gL/gR);
//   5. the room's wet copy within 1 dB of arm d's measured -12.25 dB under the dry on a speech-like input;
//   6. the two-pass lay lands within 0.5 LU of -14 LUFS with no native sound under it;
//   and the mix's hand (spark audio-control): each key moves exactly its stage, and an effect placed at 1.0 s is heard on
//   the effects bus from 1.0 s, its graphs accepted by ffmpeg with lines muted, presets and the room.
// No ffmpeg on PATH: the rendered cases skip locally and fail under CI.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { parseEbur128 } from "../../lib/adRender.ts";
import { balanceStage, dialogueGraph, dialogueLoudnessArgs, dialogueMeasureArgs, dialogueMixArgs, dialogueStemArgs, gainDb, gainStage, loudnormMeasured, monoIn, panGains, panOf, panStage, roomIr, roomIrWav, roomStage, toneStage, type DialogueLine, type DialogueSfx } from "../../lib/cut/dialogueMix.ts";
import { BUS_DEFAULTS } from "../../lib/cut/mixPlan.ts";
import { DUCK_FILTER, duckFilter, EXPORT_LOUDNORM, loudnormFilter } from "../../lib/cut/narrationMix.ts";

function onPath(bin: string): boolean {
  try {
    execFileSync(bin, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
const HAVE_FFMPEG = onPath("ffmpeg");
if (!HAVE_FFMPEG && process.env["CI"]) throw new Error("CI is set and ffmpeg is not on PATH: the dialogue mix may not skip here");

const DIR = mkdtempSync(path.join(tmpdir(), "gt-dialogue-mix-"));
afterAll(() => rmSync(DIR, { recursive: true, force: true }));

const at = (f: string) => path.join(DIR, f);
const ff = (args: string[]) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const stderrOf = (args: readonly string[]) => spawnSync("ffmpeg", [...args], { encoding: "utf8", maxBuffer: 64 << 20 }).stderr;
const pcm = (file: string, ch: number): Float32Array => {
  const b = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", String(ch), "-ar", "48000", "-"], { maxBuffer: 256 << 20 });
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4);
};
const rmsDb = (x: Float32Array) => 10 * Math.log10(x.reduce((s, v) => s + v * v, 0) / x.length);
/** Speech-shaped: pink noise falling off above 3 kHz, gated at 4 Hz. Its room wet-dry measured -12.84 dB here; the
 *  replica's C1-adrian -12.46 (and -12.25 panned, arm d), A1-2-clara -12.94; plain gated pink noise -13.30. */
const speech = (file: string, seconds: number) => ff(["-f", "lavfi", "-i", `anoisesrc=color=pink:amplitude=0.4:d=${seconds}:seed=7`, "-af", "lowpass=f=3000,lowpass=f=3000,volume='if(lt(mod(t,0.25),0.16),1,0)':eval=frame", "-ac", "1", "-ar", "44100", file]);

describe("the graph", () => {
  it("a two-line fixture with a bed, verbatim: no native sound, each line placed, the bed ducked under the voice", () => {
    const g = dialogueGraph({
      video: "/in.mp4",
      ir: "/room.wav",
      lines: [
        { file: "/a.wav", startS: 0.98, x: 0.27, direction: "low and urgent", lufs: -15.6 },
        { file: "/b.wav", startS: 3.04, trimS: 0.119, durS: 1.5, x: 0.71, direction: "quietly", lufs: -19.7 },
      ],
      bed: { file: "/bed.mp3", gainDb: 5.8 },
      totalS: 4.4,
    });
    expect(g.inputArgs).toEqual(["-i", "/in.mp4", "-i", "/a.wav", "-i", "/b.wav", "-i", "/room.wav", "-i", "/bed.mp3"]);
    expect(g.graph).toEqual([
      "[3:a]aresample=48000,asplit=2[ir0][ir1]",
      "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,volume=-7.40dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=1.102305*c0|c1=0.885959*c0[p0]",
      "[p0]asplit=2[p0d][p0w]",
      "[p0w][ir0]afir=irnorm=2:irlink=1,volume=-14dB[p0x]",
      "[p0d][p0x]amix=inputs=2:normalize=0:duration=first[r0]",
      "[r0]adelay=delays=980:all=1[l0]",
      "[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=start=0.1190,asetpts=PTS-STARTPTS,atrim=end=1.3600,afade=t=out:st=1.3300:d=0.03,volume=-6.30dB,highpass=f=90,equalizer=f=220:t=q:w=1.2:g=-2,equalizer=f=5000:t=q:w=1:g=-2,lowpass=f=11000,pan=stereo|c0=0.896309*c0|c1=1.093906*c0[p1]",
      "[p1]asplit=2[p1d][p1w]",
      "[p1w][ir1]afir=irnorm=2:irlink=1,volume=-14dB[p1x]",
      "[p1d][p1x]amix=inputs=2:normalize=0:duration=first[r1]",
      "[r1]adelay=delays=3040:all=1[l1]",
      "[l0][l1]amix=inputs=2:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=end=4.40000[vbus]",
      "[4:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=5.80dB,apad,atrim=end=4.40000[bed]",
      "[vbus]asplit=2[vkey][vmix]",
      "[bed][vkey]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=300:makeup=1[ducked]",
      "[ducked][vmix]amix=inputs=2:normalize=0:duration=first[pre]",
    ]);
    const args = dialogueMixArgs({ video: "/in.mp4", ir: "/room.wav", lines: [{ file: "/a.wav", startS: 0 }], totalS: 2, out: "/o.mp4" }).join(" ");
    expect(args).toContain("-map 0:v -map [a]");
    expect(args).not.toContain("[0:a]");
    expect(args).toContain("[vbus]anull[pre];[pre]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]");
    const m = { input_i: "-26.47", input_tp: "-10.79", input_lra: "2.90", input_thresh: "-36.9", target_offset: "0.1" };
    expect(dialogueMixArgs({ video: "/in.mp4", ir: "/room.wav", lines: [{ file: "/a.wav", startS: 0 }], totalS: 2, out: "/o.mp4" }, m).join(" ")).toContain("measured_I=-26.47:measured_TP=-10.79:measured_LRA=2.90:measured_thresh=-36.9:offset=0.1:linear=true");
  });

  it("arm d's numbers come out of the stages: gain per direction, side per speaker, L-R per side", () => {
    // mix.json lines: C1-adrian, C1-clara, A1-2-adrian, A1-2-clara, A1-3-adrian, A1-3-clara.
    const d = [
      { lufs: -15.6, dir: "low and urgent", x: 0.27, gain: -7.4, p: -0.138, lr: 1.9 },
      { lufs: -18, dir: "quietly", x: 0.25, gain: -8, p: -0.15, lr: 2.07 },
      { lufs: -15, dir: "low and tired", x: 0.28, gain: -10, p: -0.132, lr: 1.81 },
      { lufs: -19.7, dir: "quietly", x: 0.71, gain: -6.3, p: 0.126, lr: -1.73 },
      { lufs: -19.9, dir: "softly", x: 0.2, gain: -7.1, p: -0.18, lr: 2.49 },
      { lufs: -14.2, dir: "close to tears", x: 0.53, gain: -10.8, p: 0.018, lr: -0.25 },
    ];
    for (const l of d) {
      expect(gainDb(l.lufs, l.dir)).toBeCloseTo(l.gain, 5);
      expect(panOf(l.x)).toBeCloseTo(l.p, 3);
      const { gL, gR } = panGains(panOf(l.x));
      expect(20 * Math.log10(gL / gR)).toBeCloseTo(l.lr, 1);
    }
    expect(gainDb(-20, "quietly", true)).toBe(-8);
    expect(panOf(0.9, true)).toBe(0);
    expect(panOf(undefined)).toBe(0);
    const c = panGains(0);
    expect(c.gL).toBeCloseTo(1, 9);
    expect(c.gR).toBeCloseTo(1, 9);
  });

  it("the room impulse is the replica's rule: 0.40 s stereo, 8 ms of zeros, peak 1, the same bytes twice", () => {
    const [L, R] = roomIr();
    expect(L.length).toBe(19200);
    expect(L.slice(0, 384).every((v) => v === 0)).toBe(true);
    expect(L[384]).not.toBe(0);
    expect(Math.max(...L.map(Math.abs), ...R.map(Math.abs))).toBe(1);
    const a = roomIrWav(), b = roomIrWav();
    expect(a.length).toBe(44 + 19200 * 2 * 4);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it("reads loudnorm's report, and nothing from a stderr without one", () => {
    const said = 'Input #0\n[Parsed_loudnorm_0 @ 0x1] \n{\n\t"input_i" : "-26.47",\n\t"input_tp" : "-10.79",\n\t"input_lra" : "2.90",\n\t"input_thresh" : "-36.90",\n\t"output_i" : "-14.20",\n\t"target_offset" : "-0.20",\n\t"normalization_type" : "dynamic"\n}\n';
    expect(loudnormMeasured(said)).toMatchObject({ input_i: "-26.47", target_offset: "-0.20", normalization_type: "dynamic" });
    expect(loudnormMeasured("")).toBeUndefined();
    expect(loudnormMeasured("{ \"input_i\": \"-20\" }")).toBeUndefined();
  });
});

describe("the mix's hand on the graph (spark audio-control)", () => {
  const A: DialogueLine = { file: "/a.wav", startS: 0.98, x: 0.27, direction: "low and urgent", lufs: -15.6 };
  const B: DialogueLine = { file: "/b.wav", startS: 3.04, lufs: -19.7 };
  const base = { video: "/in.mp4", ir: "/room.wav", totalS: 4.4 };
  const lineOf = (l: DialogueLine) => dialogueGraph({ ...base, lines: [l] }).graph.find((c) => c.startsWith("[1:a]")) ?? "";
  const tone = toneStage();

  it("the bus builders with nothing set are today's filters, and BUS_DEFAULTS names them", () => {
    expect(duckFilter()).toBe(DUCK_FILTER);
    expect(loudnormFilter()).toBe(EXPORT_LOUDNORM);
    expect(duckFilter(BUS_DEFAULTS.duck)).toBe(DUCK_FILTER);
    expect(loudnormFilter(BUS_DEFAULTS.loudness)).toBe(EXPORT_LOUDNORM);
  });

  it("gainDb adds to the automatic gain, and stands alone when the loudness was not measured", () => {
    expect(lineOf({ ...A, gainDb: 3 })).toContain("volume=-4.40dB,");
    expect(lineOf({ ...A, gainDb: 0 })).toContain("volume=-7.40dB,");
    expect(lineOf({ file: "/a.wav", startS: 0, gainDb: -2 })).toContain("mono,volume=-2.00dB,highpass");
    expect(lineOf({ file: "/a.wav", startS: 0 })).not.toContain("volume=");
  });

  it("pan replaces the speaker's side", () => {
    expect(lineOf({ ...A, pan: 0.5 })).toContain(panStage(0.5));
    expect(lineOf({ ...A, pan: 0.5 })).not.toContain(panStage(panOf(0.27)));
  });

  it("a muted line leaves the graph; every line muted leaves silence on the voice bus", () => {
    const one = dialogueGraph({ ...base, lines: [{ ...A, mute: true }, B], bed: { file: "/bed.mp3", gainDb: -14 } });
    expect(one.inputArgs).toEqual(["-i", "/in.mp4", "-i", "/b.wav", "-i", "/room.wav", "-i", "/bed.mp3"]);
    expect(one.graph[0]).toBe("[2:a]aresample=48000,asplit=1[ir0]");
    expect(one.graph).toContain("[l0]amix=inputs=1:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=end=4.40000[vbus]");
    const none = dialogueGraph({ ...base, lines: [{ ...A, mute: true }], bed: { file: "/bed.mp3", gainDb: -14 } });
    expect(none.inputArgs).toEqual(["-i", "/in.mp4", "-i", "/room.wav", "-i", "/bed.mp3"]);
    expect(none.graph[0]).toBe("anullsrc=r=48000:cl=stereo,atrim=end=4.40000[vbus]");
    expect(none.graph).toContain("[2:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-14.00dB,apad,atrim=end=4.40000[bed]");
  });

  it("each preset is its own chain: scene is arm d, the others as the design names them", () => {
    const room = (g: string[]) => g.find((c) => c.includes("afir"));
    const of = (preset: DialogueLine["preset"]) => dialogueGraph({ ...base, lines: [{ ...A, ...(preset === undefined ? {} : { preset }) }] }).graph;
    expect(of("scene")).toEqual(of(undefined));
    expect(lineOf({ ...A, preset: "dry" })).toContain(`${tone},pan=`);
    expect(room(of("dry"))).toBeUndefined();
    expect(of("dry")).toContain("[p0]adelay=delays=980:all=1[l0]");
    expect(lineOf({ ...A, preset: "distant" })).toContain(`volume=-9.40dB,${tone},${panStage(0)}`);
    expect(room(of("distant"))).toContain("volume=-11dB");
    expect(lineOf({ ...A, preset: "radio" })).toContain("volume=-7.40dB,highpass=f=300,lowpass=f=3400,pan=");
    expect(lineOf({ ...A, preset: "radio" })).not.toContain(tone);
    expect(room(of("radio"))).toBeUndefined();
    expect(lineOf({ ...A, preset: "deessed" })).toContain(`${tone},deesser,pan=`);
    expect(room(of("deessed"))).toContain("volume=-14dB");
    expect(lineOf({ ...A, preset: "natural" })).toContain("volume=-7.40dB,pan=");
    expect(room(of("natural"))).toBeUndefined();
    // A room only for the lines that keep one: the impulse is split to them alone.
    expect(dialogueGraph({ ...base, lines: [{ ...A, preset: "natural" }, B] }).graph[0]).toBe("[3:a]aresample=48000,asplit=1[ir1]");
  });

  it("the duck and the loudness target come from the bus, in both passes and the one-pass fallback", () => {
    const input = { ...base, out: "/o.mp4", lines: [A], bed: { file: "/bed.mp3", gainDb: -14 }, duck: { ratio: 4, attackMs: 10, releaseMs: 500 }, loudness: { lufs: -16, tpDb: -1 } };
    expect(dialogueGraph(input).graph).toContain("[bed][vkey]sidechaincompress=threshold=0.02:ratio=4:attack=10:release=500:makeup=1[ducked]");
    expect(dialogueMeasureArgs(input).join(" ")).toContain("[pre]loudnorm=I=-16:TP=-1:LRA=11:print_format=json[a]");
    expect(dialogueMixArgs(input).join(" ")).toContain("[pre]loudnorm=I=-16:TP=-1:LRA=11,aresample=48000[a]");
    const m = { input_i: "-26.47", input_tp: "-10.79", input_lra: "2.90", input_thresh: "-36.9", target_offset: "0.1" };
    expect(dialogueMixArgs(input, m).join(" ")).toContain("[pre]loudnorm=I=-16:TP=-1:LRA=11:measured_I=-26.47");
    expect(loudnormMeasured('{ "input_i": "-inf", "input_tp": "-inf", "input_lra": "0.00", "input_thresh": "-inf", "target_offset": "inf" }')).toBeUndefined();
  });

  it("an effect at its start: its own channels, to -20 LUFS plus its gain, balanced, joined after the duck and before loudness", () => {
    const fx: DialogueSfx = { file: "/fx.wav", startS: 1, durS: 0.5, lufs: -30, gainDb: -2, pan: -0.5 };
    const g = dialogueGraph({ ...base, lines: [A], bed: { file: "/bed.mp3", gainDb: -14 }, sfx: [fx] });
    expect(g.inputArgs.slice(-2)).toEqual(["-i", "/fx.wav"]);
    expect(g.graph).toContain(`[4:a]aresample=48000,aformat=channel_layouts=stereo,volume=8.00dB,${balanceStage(-0.5)}[q0]`);
    expect(balanceStage(-0.5)).toMatch(/^pan=stereo\|c0=[\d.]+\*c0\|c1=[\d.]+\*c1$/);
    expect(g.graph).toContain("[q0]adelay=delays=1000:all=1[f0]");
    expect(g.graph).toContain("[f0]amix=inputs=1:duration=longest:normalize=0,asetpts=N/SR/TB,apad,atrim=end=4.40000[fxbus]");
    expect(g.graph).toContain(`[bed][vkey]${DUCK_FILTER}[ducked]`);
    expect(g.graph.at(-1)).toBe("[ducked][vmix][fxbus]amix=inputs=3:normalize=0:duration=first[pre]");
    // Unmeasured, its gainDb alone; as scene it takes the room from the impulse's split; muted it is gone.
    const scene = dialogueGraph({ ...base, lines: [A], sfx: [{ file: "/fx.wav", startS: 1, gainDb: 1, preset: "scene" }] });
    expect(scene.graph[0]).toBe("[2:a]aresample=48000,asplit=2[ir0][irf0]");
    expect(scene.graph).toContain("[3:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.00dB[q0]");
    expect(scene.graph).toContain("[q0w][irf0]afir=irnorm=2:irlink=1,volume=-14dB[q0x]");
    expect(scene.graph.at(-1)).toBe("[vbus][fxbus]amix=inputs=2:normalize=0:duration=first[pre]");
    expect(dialogueGraph({ ...base, lines: [A], sfx: [{ ...fx, mute: true }] })).toEqual(dialogueGraph({ ...base, lines: [A] }));
  });
});

describe.skipIf(!HAVE_FFMPEG)("the dialogue mix, measured", { timeout: 120_000 }, () => {
  it("a line at x 0.8 measures the L-R its pan gains promise, within 0.1 dB", () => {
    const src = at("pan.wav");
    speech(src, 2);
    for (const x of [0.8, 0.27]) {
      const p = panOf(x);
      const out = at(`pan-${x}.wav`);
      ff(["-i", src, "-af", [monoIn(), gainStage(-6), toneStage(), panStage(p)].join(","), "-c:a", "pcm_f32le", out]);
      const s = pcm(out, 2);
      let l = 0, r = 0;
      for (let i = 0; i < s.length; i += 2) {
        l += (s[i] ?? 0) ** 2;
        r += (s[i + 1] ?? 0) ** 2;
      }
      const { gL, gR } = panGains(p);
      expect(Math.abs(10 * Math.log10(l / r) - 20 * Math.log10(gL / gR))).toBeLessThan(0.1);
    }
  });

  it("the room's wet copy sits within 1 dB of arm d's -12.25 dB under the dry line", () => {
    const src = at("room-src.wav"), ir = at("room.wav"), dry = at("dry.wav"), wet = at("wet.wav");
    speech(src, 3);
    writeFileSync(ir, roomIrWav());
    const pre = [monoIn(), toneStage(), panStage(0)].join(",");
    ff(["-i", src, "-af", pre, "-c:a", "pcm_f32le", dry]);
    const [, wetChain] = roomStage("v", "ir", "o", -14);
    ff(["-i", src, "-i", ir, "-filter_complex", `[0:a]${pre}[v];[1:a]aresample=48000[ir];${(wetChain ?? "").replace("[vw]", "[v]").replace("[vx]", "[a]")}`, "-map", "[a]", "-c:a", "pcm_f32le", wet]);
    expect(Math.abs(rmsDb(pcm(wet, 1)) - rmsDb(pcm(dry, 1)) - -12.25)).toBeLessThan(1);
  });

  it("two lines and a bed lay in two passes within 0.5 LU of -14 LUFS, the picture kept", () => {
    const video = at("in.mp4"), a = at("a.wav"), b = at("b.wav"), bed = at("bed.wav"), ir = at("lay-room.wav"), out = at("laid.mp4");
    ff(["-f", "lavfi", "-i", "color=c=black:s=64x64:r=24:d=5", "-f", "lavfi", "-i", "sine=f=3000:d=5", "-c:v", "mpeg4", "-c:a", "aac", "-shortest", video]);
    speech(a, 1.6);
    speech(b, 1.4);
    ff(["-f", "lavfi", "-i", "anoisesrc=color=brown:amplitude=0.05:d=5:seed=3", "-ac", "2", bed]);
    writeFileSync(ir, roomIrWav());
    const lufsOf = (f: string) => parseEbur128(stderrOf(dialogueLoudnessArgs(f)))?.integratedLufs;
    const la = lufsOf(a), lb = lufsOf(b);
    expect(la).toBeTypeOf("number");
    const input = { video, ir, out, totalS: 5, bed: { file: bed, gainDb: -14 }, lines: [{ file: a, startS: 0.5, x: 0.27, direction: "quietly", ...(la === undefined ? {} : { lufs: la }) }, { file: b, startS: 2.8, x: 0.71, ...(lb === undefined ? {} : { lufs: lb }) }] };
    const measured = loudnormMeasured(stderrOf(dialogueMeasureArgs(input)));
    expect(measured).toBeDefined();
    execFileSync("ffmpeg", dialogueMixArgs(input, measured));
    const r = parseEbur128(stderrOf(["-hide_banner", "-nostats", "-i", out, "-vn", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"]));
    expect(Math.abs((r?.integratedLufs ?? 0) - -14)).toBeLessThan(0.5);
    const streams = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", out], { encoding: "utf8" }).stdout.trim().split(/\s+/);
    expect(streams).toEqual(["video", "audio"]);
  });
});

describe.skipIf(!HAVE_FFMPEG)("the mix's effects, rendered (spark audio-control)", { timeout: 120_000 }, () => {
  it("an effect placed at 1.0 s on a 3 s cut: the effects bus is silent before it and carries it from ~1.0 s", () => {
    const video = at("fx-in.mp4"), line = at("fx-line.wav"), hit = at("fx-hit.wav"), ir = at("fx-room.wav"), stem = at("fx-stem.wav");
    ff(["-f", "lavfi", "-i", "color=c=black:s=64x64:r=24:d=3", "-f", "lavfi", "-i", "sine=f=3000:d=3", "-c:v", "mpeg4", "-c:a", "aac", "-shortest", video]);
    speech(line, 1);
    ff(["-f", "lavfi", "-i", "sine=f=1000:d=0.6", "-ac", "2", hit]);
    writeFileSync(ir, roomIrWav());
    execFileSync("ffmpeg", dialogueStemArgs({ video, ir, lines: [{ file: line, startS: 0.2 }], sfx: [{ file: hit, startS: 1, durS: 0.6 }], totalS: 3, out: stem }, "fx"));
    const s = pcm(stem, 2);
    const first = s.findIndex((v) => Math.abs(v) > 0.01) / 2 / 48000;
    expect(Math.abs(first - 1)).toBeLessThan(0.02);
    expect(rmsDb(s.slice(0, 2 * 48000 * 0.9))).toBeLessThan(-90);
    // lavfi's sine is 1/8 full scale: about -21 dBFS RMS per channel, nothing quiet about it next to the silence before.
    expect(rmsDb(s.slice(2 * 48000 * 1.1, 2 * 48000 * 1.5))).toBeGreaterThan(-30);
  });

  it("ffmpeg takes every new graph: a muted line, presets with and without the room, an effect in the room, every line muted", () => {
    const video = at("g-in.mp4"), a = at("g-a.wav"), b = at("g-b.wav"), hit = at("g-hit.wav"), bed = at("g-bed.wav"), ir = at("g-room.wav");
    ff(["-f", "lavfi", "-i", "color=c=black:s=64x64:r=24:d=3", "-f", "lavfi", "-i", "sine=f=3000:d=3", "-c:v", "mpeg4", "-c:a", "aac", "-shortest", video]);
    speech(a, 1);
    speech(b, 1);
    ff(["-f", "lavfi", "-i", "sine=f=1000:d=0.4", "-ac", "2", hit]);
    ff(["-f", "lavfi", "-i", "anoisesrc=color=brown:amplitude=0.05:d=3:seed=3", "-ac", "2", bed]);
    writeFileSync(ir, roomIrWav());
    const common = { video, ir, totalS: 3, bed: { file: bed, gainDb: -14 }, duck: { ratio: 4, attackMs: 10, releaseMs: 500 }, loudness: { lufs: -16, tpDb: -1 } };
    const cases: { lines: DialogueLine[]; sfx: DialogueSfx[] }[] = [
      { lines: [{ file: a, startS: 0.2, preset: "radio", gainDb: 2, pan: -0.4 }, { file: b, startS: 1.6, mute: true }], sfx: [{ file: hit, startS: 1, preset: "scene", pan: 0.3 }, { file: hit, startS: 2.8, durS: 0.4, preset: "distant" }] },
      { lines: [{ file: a, startS: 0.2, preset: "deessed" }, { file: b, startS: 1.6, preset: "natural" }], sfx: [{ file: hit, startS: 0.5, preset: "radio" }] },
      { lines: [{ file: a, startS: 0.2, mute: true }], sfx: [{ file: hit, startS: 0.5 }] },
    ];
    for (const [i, c] of cases.entries()) {
      const out = at(`g-out-${i}.mp4`);
      const r = spawnSync("ffmpeg", dialogueMixArgs({ ...common, ...c, out }), { encoding: "utf8" });
      expect(r.stderr).toBe("");
      expect(r.status).toBe(0);
    }
  });
});
