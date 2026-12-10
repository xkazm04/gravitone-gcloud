// THE REPERTORY'S SOUND (spark robot-repertory WP2): tone speech is the same bytes twice and sits in a voice's
// band, a mix lands on -14 LUFS under the ceiling at 20 s and at 6 s, the shelf refuses a sound nobody can
// source or licence, and the sound proof is four files with one picture and one sound of the same length.
// REP_ROOT is a temp folder: nothing here reaches foundry-out/robot-world. Skips its ffmpeg half off PATH.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { MIX_LUFS, SILENT_LUFS, SILENT_PEAK_DB, measureLoudness, mixTracks, secondsOf } from "../../lib/rep/mix.ts";
import { sketchDir } from "../../lib/rep/paths.ts";
import { addSound, readShelf, removeSound } from "../../lib/rep/shelf.ts";
import { SYLLABLE_S, TONE_MAX_HZ, TONE_MIN_HZ, TONE_RATE, syllables, tonePlan, toneSpeech } from "../../lib/rep/tones.ts";
import { RepError, SOUND_TAKES, type Kit, type Sketch } from "../../lib/rep/types.ts";
import { fetchShelf, parseList } from "../../pipeline/rep/shelf-fetch.mts";
import { mixSketchWith, soundTakesWith, type SoundDeps } from "../../pipeline/rep/takes.mts";

const ready = spawnSync("ffmpeg", ["-version"], { windowsHide: true }).status === 0;
const ROOT = mkdtempSync(path.join(tmpdir(), "rep-"));
const before = process.env["REP_ROOT"];
beforeAll(() => {
  process.env["REP_ROOT"] = ROOT;
});
afterAll(() => {
  if (before === undefined) delete process.env["REP_ROOT"];
  else process.env["REP_ROOT"] = before;
  rmSync(ROOT, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
});

const KIT: Kit = {
  cast: [
    { id: "bolt", name: "Bolt", voice: { baseHz: 420, stepHz: 60, wave: "square" }, cards: ["idle"] },
    { id: "nan", name: "Nan", voice: { baseHz: 700, stepHz: 90, wave: "triangle" }, cards: ["idle"] },
  ],
  sets: [],
  skins: [],
  beds: [],
  hits: [],
};
const sketch = (seconds: number, o: { bed?: string; hits?: boolean } = {}): Sketch => ({
  id: `s${String(seconds)}`,
  format: "sketch",
  state: "pitch",
  engine: "test",
  set: "kitchen",
  skin: "house",
  ...(o.bed !== undefined ? { bed: o.bed } : {}),
  pitch: { coldOpen: "a toaster answers the help line", button: "it was the toaster all along" },
  seconds,
  beats: [
    { t: 0.5, who: "bolt", card: "idle", say: "Have you tried turning it off and on again?" },
    { t: 3.2, who: "nan", card: "idle", say: "I am the toaster, Kevin.", ...(o.hits === true ? { hit: "clank" } : {}) },
    ...(seconds > 10
      ? [
          { t: 9, who: "bolt", card: "idle", say: "That explains the crumbs in my inbox." },
          { t: 14, who: "nan", card: "idle", say: "Every morning. Every single morning?", ...(o.hits === true ? { hit: "thud" } : {}) },
        ]
      : [{ t: 5.2, who: "bolt", card: "idle", ...(o.hits === true ? { hit: "thud" } : {}) }]),
  ],
});
const ff = (args: string[]): void => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-nostdin", "-y", ...args], { windowsHide: true, encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr.split(/\r?\n/).slice(-3).join(" | "));
};
const pcm = (wav: Buffer): Int16Array => new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2);

describe("tone speech", () => {
  test("syllables are vowel groups, at least one a word", () => {
    expect(syllables("I am the toaster, Kevin.")).toBe(7);
    expect(syllables("Hmm. Pfft!")).toBe(2);
    expect(syllables("Café déjà vu")).toBe(5);
    expect(syllables("  ...  ")).toBe(0);
    expect(tonePlan("I am the toaster, Kevin.")).toHaveLength(7);
  });

  test("the same sketch is the same bytes, exactly seconds * 48000 samples", () => {
    const a = toneSpeech(sketch(6), KIT);
    const b = toneSpeech(sketch(6), KIT);
    expect(createHash("sha256").update(a).digest("hex")).toBe(createHash("sha256").update(b).digest("hex"));
    expect(a.readUInt32LE(24)).toBe(48_000);
    expect(a.readUInt16LE(22)).toBe(1);
    expect(a.readUInt16LE(34)).toBe(16);
    expect((a.length - 44) / 2).toBe(6 * 48_000);
    expect((toneSpeech(sketch(20), KIT).length - 44) / 2).toBe(20 * 48_000);
    expect((toneSpeech({ ...sketch(6), seconds: 6.37 }, KIT).length - 44) / 2).toBe(Math.round(6.37 * 48_000));
  });

  test("peaks at -9 dBFS, is silent outside a caption, and no tone starts or ends on a step", () => {
    const x = pcm(toneSpeech(sketch(6), KIT));
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    expect(20 * Math.log10(peak / 32767)).toBeCloseTo(-9, 1);
    // Nothing before the first beat's `t`, and the first sample of the first tone is the start of a 5 ms rise.
    const first = Math.round(0.5 * TONE_RATE);
    expect(x.subarray(0, first).every((v) => v === 0)).toBe(true);
    expect(Math.abs(x[first + 1]!)).toBeLessThan(40);
    // The largest jump between neighbours stays a waveform's own slope, far under a click's full-scale step.
    let jump = 0;
    for (let i = 1; i < x.length; i++) jump = Math.max(jump, Math.abs(x[i]! - x[i - 1]!));
    expect(jump).toBeLessThan(32767 * 0.2);
  });

  test("about nine syllables a second, the last tone falls and a question rises", () => {
    const plan = tonePlan("it is on");
    expect(plan[1]!.at - plan[0]!.at).toBeCloseTo(SYLLABLE_S + 0.045, 5);
    expect(tonePlan("Stop.").at(-1)!.glide).toBeLessThan(1);
    expect(tonePlan("Stop?").at(-1)!.glide).toBeGreaterThan(1);
    expect(tonePlan("turning turning").map((t) => t.k)).toEqual([...tonePlan("turning").map((t) => t.k), ...tonePlan("turning").map((t) => t.k)]);
  });

  test("the energy of a spoken line sits in 200-1400 Hz", () => {
    for (const who of ["bolt", "nan"]) {
      const s: Sketch = { ...sketch(3), beats: [{ t: 0, who, card: "idle", say: "Have you tried turning it off and on again?" }] };
      const x = pcm(toneSpeech(s, KIT));
      // A plain DFT of 100 ms slices at 10 Hz steps: slow and exact enough for one number.
      const n = 4800;
      let num = 0;
      let all = 0;
      let inBand = 0;
      for (let at = 0; at + n <= TONE_RATE * 2; at += n) {
        for (let f = 50; f <= 8000; f += 50) {
          let re = 0;
          let im = 0;
          const w = (2 * Math.PI * f) / TONE_RATE;
          for (let i = 0; i < n; i++) {
            const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
            re += x[at + i]! * hann * Math.cos(w * i);
            im += x[at + i]! * hann * Math.sin(w * i);
          }
          const p = re * re + im * im;
          num += p * f;
          all += p;
          if (f >= TONE_MIN_HZ && f <= TONE_MAX_HZ) inBand += p;
        }
      }
      const centroid = num / all;
      console.log(`tone speech ${who}: centroid ${centroid.toFixed(0)} Hz, ${((100 * inBand) / all).toFixed(1)}% of energy in ${String(TONE_MIN_HZ)}-${String(TONE_MAX_HZ)} Hz`);
      expect(centroid).toBeGreaterThan(TONE_MIN_HZ);
      expect(centroid).toBeLessThan(TONE_MAX_HZ);
      expect(inBand / all).toBeGreaterThan(0.9);
    }
  });

  test("a speaker the kit does not hold is refused by name", () => {
    expect(() => toneSpeech({ ...sketch(6), beats: [{ t: 0, who: "ghost", card: "idle", say: "boo" }] }, KIT)).toThrow(/"ghost"/);
  });
});

describe.skipIf(!ready)("the shelf and the mix", () => {
  const src = path.join(ROOT, "src");
  const file = (name: string): string => path.join(src, name);
  beforeAll(() => {
    mkdirSync(src, { recursive: true });
    // A clank: a noise burst that dies in 250 ms. A thud: 70 Hz dying in 400 ms. Each with silence around it.
    ff(["-f", "lavfi", "-i", "anoisesrc=d=0.25:c=white:a=0.9:s=7", "-af", "afade=t=out:st=0.01:d=0.24,lowpass=f=3000,adelay=300:all=1,apad=pad_dur=0.5", file("clank.wav")]);
    ff(["-f", "lavfi", "-i", "sine=f=70:d=0.4", "-af", "afade=t=out:st=0:d=0.4,volume=8dB,adelay=300:all=1,apad=pad_dur=0.5", file("thud.wav")]);
    ff(["-f", "lavfi", "-i", "sine=f=220:d=6", "-af", "tremolo=f=2:d=0.6", "-ac", "2", file("hum.wav")]);
  });

  test("addSound refuses no licence, no source and an id twice; a hit is trimmed and measured", async () => {
    expect(await readShelf()).toEqual([]);
    await expect(addSound({ id: "clank", from: file("clank.wav"), kind: "hit", source: "made here", licence: "  " })).rejects.toThrow(/no licence/);
    await expect(addSound({ id: "clank", from: file("clank.wav"), kind: "hit", source: "", licence: "CC0 1.0" })).rejects.toThrow(/no source/);
    await expect(addSound({ id: "../clank", from: file("clank.wav"), kind: "hit", source: "made here", licence: "CC0 1.0" })).rejects.toBeInstanceOf(RepError);
    expect(await readShelf()).toEqual([]);
    expect(existsSync(path.join(ROOT, "kit", "shelf", "hits", "clank.wav"))).toBe(false);

    const clank = await addSound({ id: "clank", from: file("clank.wav"), kind: "hit", source: "made here", licence: "CC0 1.0, this test" });
    expect(clank.file).toBe("hits/clank.wav");
    // 1.05 s on the way in (0.3 s lead, 0.25 s of sound, 0.5 s tail); the silence either side is gone.
    expect(clank.seconds).toBeGreaterThan(0.1);
    expect(clank.seconds).toBeLessThan(0.3);
    expect(clank.lufs).toBeLessThan(0);
    expect(clank.lufs).toBeGreaterThan(SILENT_LUFS);
    expect(clank.peakDb).toBeLessThanOrEqual(0.5);
    await expect(addSound({ id: "clank", from: file("thud.wav"), kind: "hit", source: "made here", licence: "CC0 1.0" })).rejects.toThrow(/already on the shelf/);

    await addSound({ id: "thud", from: file("thud.wav"), kind: "hit", source: "made here", licence: "CC0 1.0, this test" });
    const hum = await addSound({ id: "hum", from: file("hum.wav"), kind: "bed", source: "made here", licence: "CC0 1.0, this test" });
    expect(hum.file).toBe("beds/hum.wav");
    expect(hum.seconds).toBeCloseTo(6, 1);
    const shelf = JSON.parse(readFileSync(path.join(ROOT, "kit", "shelf", "shelf.json"), "utf8")) as unknown[];
    expect(shelf).toHaveLength(3);
    expect((await readShelf()).map((e) => e.id)).toEqual(["clank", "thud", "hum"]);
    expect(readFileSync(path.join(ROOT, "kit", "shelf", "hits", "clank.wav")).readUInt32LE(24)).toBe(48_000);

    await addSound({ id: "gone", from: file("thud.wav"), kind: "hit", source: "made here", licence: "CC0 1.0" });
    expect(await removeSound("gone")).toBe(true);
    expect(await removeSound("gone")).toBe(false);
    expect((await readShelf()).map((e) => e.id)).toEqual(["clank", "thud", "hum"]);
  }, 60_000);

  test("a fetch list carries the page and its licence line onto the record, and drops a hit past 3 s", async () => {
    expect(() => parseList([{ id: "a", url: "https://example.org/a.wav", page: "https://example.org/a" }])).toThrow(/"licence" is missing/);
    expect(() => parseList([{ id: "a", url: "https://example.org/a.wav", page: "https://example.org/a", licence: "CC0 1.0", from: 2, to: 1 }])).toThrow(/"to" is not after "from"/);
    // The cache holds both downloads under their URL's file name, so nothing here asks a host.
    const cache = path.join(ROOT, "cache");
    mkdirSync(cache, { recursive: true });
    ff(["-i", file("thud.wav"), path.join(cache, "Dull thud.wav")]);
    ff(["-f", "lavfi", "-i", "sine=f=300:d=5", path.join(cache, "drone.wav")]);
    ff(["-f", "lavfi", "-i", "sine=f=300:d=1", "-af", "volume=-22dB", path.join(cache, "faint.wav")]);
    const list = parseList([
      { id: "cached-thud", url: "https://example.org/sounds/Dull%20thud.wav", page: "https://example.org/sounds/Dull_thud", licence: "Public domain, a recordist, example.org" },
      { id: "cached-cut", url: "https://example.org/sounds/drone.wav", page: "https://example.org/sounds/drone", licence: "CC0 1.0, a recordist", from: 1, to: 1.5 },
      { id: "cached-drone", url: "https://example.org/sounds/drone.wav", page: "https://example.org/sounds/drone", licence: "CC0 1.0, a recordist" },
      { id: "clank", url: "https://example.org/sounds/drone.wav", page: "https://example.org/sounds/drone", licence: "CC0 1.0, a recordist" },
      { id: "cached-faint", url: "https://example.org/sounds/faint.wav", page: "https://example.org/sounds/faint", licence: "CC0 1.0, a recordist" },
    ]);
    const r = await fetchShelf(list, cache);
    expect(r.map((x) => x.outcome)).toEqual(["added", "added", "dropped", "skipped", "dropped"]);
    expect(r[4]).toMatchObject({ why: expect.stringMatching(/^it peaks at -4\d\.\d dBFS/) as unknown });
    expect(r[2]).toMatchObject({ why: "5.00 s is past the 3 s a hit may run" });
    const shelf = await readShelf();
    expect(shelf.find((e) => e.id === "cached-thud")).toMatchObject({ source: "https://example.org/sounds/Dull_thud", licence: "Public domain, a recordist, example.org", kind: "hit" });
    expect(shelf.find((e) => e.id === "cached-cut")!.seconds).toBeCloseTo(0.5, 1);
    expect(shelf.some((e) => e.id === "cached-drone")).toBe(false);
    expect(existsSync(path.join(ROOT, "kit", "shelf", "hits", "cached-drone.wav"))).toBe(false);
    expect(await removeSound("cached-thud")).toBe(true);
    expect(await removeSound("cached-cut")).toBe(true);
  }, 60_000);

  test("tones and two hits: -14 +/- 0.5 LUFS under -1.0 dBTP at 20 s, and what 6 s measures", async () => {
    for (const seconds of [20, 6]) {
      const s = sketch(seconds, { hits: true });
      const tones = file(`tones-${String(seconds)}.wav`);
      writeFileSync(tones, toneSpeech(s, KIT));
      const hits = s.beats.filter((b) => b.hit !== undefined).map((b) => ({ file: path.join(ROOT, "kit", "shelf", "hits", `${b.hit!}.wav`), startS: b.t, gainDb: 3 }));
      const out = file(`mix-${String(seconds)}.wav`);
      const m = await mixTracks([{ file: tones, startS: 0 }, ...hits], seconds, out);
      console.log(`mix ${String(seconds)} s, tones + two hits: ${m.lufs.toFixed(1)} LUFS, ${m.peakDb.toFixed(1)} dBTP`);
      expect(m.silent).toBe(false);
      expect(Math.abs(m.lufs - MIX_LUFS)).toBeLessThanOrEqual(0.5);
      expect(m.peakDb).toBeLessThanOrEqual(-1.0);
      // The written file, read back: 48 kHz, stereo, 16 bit, exactly `seconds` long.
      const wav = readFileSync(out);
      expect(wav.readUInt32LE(24)).toBe(48_000);
      expect(wav.readUInt16LE(22)).toBe(2);
      const data = wav.indexOf("data", 12, "ascii");
      expect(wav.readUInt32LE(data + 4)).toBe(seconds * 48_000 * 4);
      // And the meter agrees with itself on a second reading of the file.
      expect((await measureLoudness(out)).lufs).toBe(m.lufs);
    }
    // The sparse 6 s cases: one line, and two hits with no line at all.
    const line = await mixTracks([{ file: file("tones-6.wav"), startS: 0 }], 6, file("mix-6-line.wav"));
    const sparse = await mixTracks(
      [
        { file: path.join(ROOT, "kit", "shelf", "hits", "clank.wav"), startS: 1 },
        { file: path.join(ROOT, "kit", "shelf", "hits", "thud.wav"), startS: 4 },
      ],
      6,
      file("mix-6-hits.wav"),
    );
    console.log(`mix 6 s, tones alone: ${line.lufs.toFixed(1)} LUFS, ${line.peakDb.toFixed(1)} dBTP`);
    console.log(`mix 6 s, two hits alone: ${sparse.lufs.toFixed(1)} LUFS, ${sparse.peakDb.toFixed(1)} dBTP`);
    expect(Math.abs(line.lufs - MIX_LUFS)).toBeLessThanOrEqual(0.5);
    expect(line.peakDb).toBeLessThanOrEqual(-1.0);
    expect(sparse.peakDb).toBeLessThanOrEqual(-1.0);
  }, 120_000);

  test("no tracks is silence of the right length, and its loudness is not a measurement", async () => {
    const out = file("silence.wav");
    const m = await mixTracks([], 6, out);
    expect(m).toEqual({ lufs: SILENT_LUFS, peakDb: SILENT_PEAK_DB, silent: true });
    expect(await secondsOf(out)).toBeCloseTo(6, 3);
    expect(JSON.stringify(m)).not.toMatch(/null|NaN|Infinity/);
    await expect(mixTracks([{ file: out, startS: -1 }], 6, out)).rejects.toBeInstanceOf(RepError);
  }, 30_000);

  const streams = (f: string): string[] => {
    const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "default=nw=1:nk=1", f], { windowsHide: true, encoding: "utf8" });
    return r.stdout.trim().split(/\r?\n/).sort();
  };
  const deps = async (s: Sketch): Promise<SoundDeps & { shots: { out: string; captions: boolean }[] }> => {
    const shots: { out: string; captions: boolean }[] = [];
    return {
      sketch: s,
      kit: KIT,
      shelf: await readShelf(),
      shots,
      // The stand-in for WP1's stage: a test card of the sketch's length, silent, as an animatic is.
      shoot: async (o) => {
        shots.push({ out: o.out, captions: o.captions });
        ff(["-f", "lavfi", "-i", `testsrc=s=270x480:r=30:d=${String(s.seconds)}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", o.out]);
      },
    };
  };

  test("the sound proof is four files, each one picture and one sound of the same length", async () => {
    const d = await deps({ ...sketch(6, { bed: "hum", hits: true }), id: "proof" });
    const takes = await soundTakesWith(d);
    expect(Object.keys(takes).sort()).toEqual([...SOUND_TAKES].sort());
    expect(d.shots.map((x) => x.captions)).toEqual([false, true]);
    for (const take of SOUND_TAKES) {
      expect(takes[take]).toBe(path.join(sketchDir("proof"), "takes", `${take}.mp4`));
      expect(streams(takes[take])).toEqual(["audio", "video"]);
      const v = await secondsOf(takes[take], "v");
      const a = await secondsOf(takes[take], "a");
      console.log(`take ${take}: video ${v.toFixed(3)} s, audio ${a.toFixed(3)} s`);
      expect(v).toBeCloseTo(6, 1);
      // AAC is written in 1024-sample frames: the sound may end up to one frame (21 ms) past the picture.
      expect(Math.abs(a - v)).toBeLessThan(0.03);
    }
    const record = JSON.parse(readFileSync(path.join(sketchDir("proof"), "takes", "takes.json"), "utf8")) as { takes: Record<string, { layers: string[]; lufs?: number; silent?: true }> };
    expect(record.takes["all"]!.layers).toEqual(["bed", "tones", "hits"]);
    for (const take of SOUND_TAKES) expect(Math.abs(record.takes[take]!.lufs! - MIX_LUFS)).toBeLessThanOrEqual(0.5);

    const short = await mixSketchWith(d);
    expect(short).toBe(path.join(sketchDir("proof"), "short.mp4"));
    expect(streams(short)).toEqual(["audio", "video"]);
  }, 180_000);

  test("a sketch with no bed says its first two takes are silent, and a hit off the shelf is refused", async () => {
    const d = await deps({ ...sketch(6, { hits: true }), id: "nobed" });
    const takes = await soundTakesWith(d);
    expect(takes.note).toBe("silent: bed, bed-captions - nobed names no bed");
    expect(streams(takes.bed)).toEqual(["audio", "video"]);
    const record = JSON.parse(readFileSync(path.join(sketchDir("nobed"), "takes", "takes.json"), "utf8")) as { takes: Record<string, { lufs?: number; silent?: true }> };
    expect(record.takes["bed"]).toMatchObject({ silent: true });
    expect(record.takes["bed"]!.lufs).toBeUndefined();
    expect(record.takes["all"]!.silent).toBeUndefined();

    const bad = await deps({ ...sketch(6), id: "bad", beats: [{ t: 1, who: "bolt", card: "idle", hit: "anvil" }] });
    await expect(soundTakesWith(bad)).rejects.toThrow(/"anvil", which is not on the shelf/);
    await expect(mixSketchWith({ ...bad, sketch: { ...bad.sketch, id: "unshot" } })).rejects.toThrow(/no animatic/);
  }, 180_000);
});
