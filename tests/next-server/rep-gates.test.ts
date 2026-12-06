// THE REPERTORY'S GATES (lib/rep/gates/) - each gate GREEN on a good clip and RED on a failure planted for it.
// A gate that has never gone red is not a gate: the plants below are the proof each one can refuse.
//
// The media is made once, with ffmpeg's lavfi sources, in a temp REP_ROOT (no browser, no network, nothing of the
// operator's): a good 6 s 1080x1920 30 fps clip of moving content under a -14 LUFS tone, then one file a plant.
// The kit's lint and the shelf are WP1's and WP2's; they are handed to the gates here, as `runGatesWith` allows.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = mkdtempSync(path.join(tmpdir(), "rep-"));
process.env["REP_ROOT"] = ROOT;

import { buttonGate, captionsGate, holdsGate, holesGate, kitGate, measureLoudness, runGatesWith, shapeGate, soundGate, spawnRunner, ToolMissing, type GateDeps, type Runner } from "../../lib/rep/gates/index.ts";
import { gatesFile, sketchDir, sketchFile } from "../../lib/rep/paths.ts";
import { GATES, RepError, type Beat, type GateReport, type Kit, type ShelfEntry, type Sketch } from "../../lib/rep/types.ts";

const MEDIA = path.join(ROOT, "media");
const m = (name: string): string => path.join(MEDIA, name);
const X264 = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"];
const ff = (...args: string[]): void => {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
};
const MOVING = "testsrc2=s=1080x1920:r=30";

const BEATS: readonly Beat[] = [
  { t: 0, who: "unit-7", card: "idle", at: "left", say: "Morning shift" },
  { t: 2, who: "bolt", card: "turn", at: "right", hit: "servo-short" },
  { t: 4.5, who: "unit-7", card: "point", say: "That is my chair", button: true },
];
const sketch = (over: Partial<Sketch> = {}): Sketch => ({ id: "good", format: "sketch", state: "animatic", engine: "test", set: "floor", skin: "house", bed: "hum", pitch: { coldOpen: "a chair", button: "the chair" }, beats: BEATS, seconds: 6, ...over });

const KIT: Kit = { cast: [], sets: [], skins: [], beds: ["hum"], hits: ["servo-short"] };
const entry = (id: string, kind: "bed" | "hit", over: Partial<ShelfEntry> = {}): ShelfEntry => ({ id, file: `${kind}s/${id}.wav`, kind, source: "made here", licence: "studio-made, all rights held", lufs: -20, peakDb: -6, seconds: 1, ...over });
const SHELF: readonly ShelfEntry[] = [entry("hum", "bed"), entry("servo-short", "hit")];
const shelf = async (): Promise<readonly ShelfEntry[]> => SHELF;

/** A machine with no ffmpeg and no ffprobe. */
const noTool: Runner = async (bin) => {
  throw new ToolMissing(`${bin} did not start: spawn ${bin} ENOENT`);
};

const deps = (over: Partial<GateDeps> = {}): GateDeps => ({
  readSketch: async (id) => JSON.parse(readFileSync(sketchFile(id), "utf8")) as Sketch,
  readKit: async () => KIT,
  lint: () => [],
  readShelf: shelf,
  run: spawnRunner,
  ...over,
});

function putSketch(id: string, s: Sketch, files: Readonly<Record<string, string>>): void {
  mkdirSync(sketchDir(id), { recursive: true });
  writeFileSync(sketchFile(id), JSON.stringify({ ...s, id }));
  for (const [name, from] of Object.entries(files)) copyFileSync(from, path.join(sketchDir(id), name));
}

let goodWallMs = 0;

beforeAll(async () => {
  mkdirSync(MEDIA, { recursive: true });
  // The tone is measured, then turned by exactly what it is short of -14 LUFS: the fixture's loudness is a
  // measurement, not an amplitude guessed from a formula.
  ff("-f", "lavfi", "-i", "sine=f=1000:r=48000:d=6", "-c:a", "pcm_s16le", m("tone.wav"));
  const raw = await measureLoudness(m("tone.wav"), spawnRunner);
  const gain = (-14 - raw.lufs).toFixed(2);
  const AAC = ["-c:a", "aac", "-b:a", "192k"];
  ff("-f", "lavfi", "-i", `${MOVING}:d=6`, "-i", m("tone.wav"), ...X264, "-af", `volume=${gain}dB`, ...AAC, m("good.mp4"));
  ff("-i", m("good.mp4"), "-c:v", "copy", "-an", m("silent.mp4"));
  ff("-i", m("good.mp4"), "-c:v", "copy", "-af", "volume=6dB", ...AAC, m("hot.mp4"));
  ff("-i", m("good.mp4"), "-map", "0:v", "-map", "0:a", "-map", "0:a", "-c", "copy", m("two-audio.mp4"));
  // 181 s two ways: at 30 fps (a flat grey, so it encodes in seconds) and at 2 fps (a second plant: the rate).
  ff("-f", "lavfi", "-i", "color=c=gray:s=1080x1920:r=30:d=181", ...X264, m("long.mp4"));
  ff("-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=2:d=181", ...X264, m("long-2fps.mp4"));
  ff("-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=6", ...X264, m("landscape.mp4"));
  ff("-f", "lavfi", "-i", `${MOVING}:d=6`, "-vf", "drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='between(t,2.5,3.5)'", ...X264, m("black.mp4"));
  ff("-f", "lavfi", "-i", `${MOVING}:d=4.5`, "-vf", "tpad=stop_mode=clone:stop_duration=1.5", ...X264, m("held.mp4"));
}, 120_000);

afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true });
});

describe("kit", () => {
  it("passes a clean lint and fails on the first line of a dirty one", () => {
    expect(kitGate(sketch(), KIT, () => [])).toMatchObject({ gate: "kit", status: "pass" });
    const seventh = kitGate(sketch(), KIT, () => ['beat 2.00 s: "unit-13" is not in the cast', 'beat 2.00 s: "unit-13" has no card "turn"']);
    expect(seventh.status).toBe("fail");
    expect(seventh.detail).toContain("unit-13");
    expect(seventh.detail).toContain("first of 2");
  });
  it("is unmeasured when the lint or the kit is not there", () => {
    const thrown = kitGate(sketch(), KIT, () => {
      throw new RepError("lintSketch is not built yet.");
    });
    expect(thrown).toMatchObject({ status: "unmeasured" });
    expect(thrown.detail).toContain("not built yet");
    expect(kitGate(sketch(), undefined, () => [], "kit.json is missing")).toMatchObject({ status: "unmeasured" });
  });
});

describe("shape", () => {
  it("passes 1080x1920 at 30 fps of the sketch's length", async () => {
    expect(await shapeGate(sketch(), m("good.mp4"), spawnRunner)).toMatchObject({ status: "pass" });
  });
  it("fails 181 s at 30 fps on the length alone", async () => {
    const r = await shapeGate(sketch({ seconds: 181 }), m("long.mp4"), spawnRunner);
    expect(r.status).toBe("fail");
    expect(r.detail).toBe("181.00 s is outside 3..180 s");
  });
  it("fails 181 s at 2 fps on the rate too", async () => {
    const r = await shapeGate(sketch({ seconds: 181 }), m("long-2fps.mp4"), spawnRunner);
    expect(r.status).toBe("fail");
    expect(r.detail).toContain("2 fps, not 30");
    expect(r.detail).toContain("181.00 s");
  });
  it("fails a landscape file and a length the sketch did not say", async () => {
    const wide = await shapeGate(sketch(), m("landscape.mp4"), spawnRunner);
    expect(wide).toMatchObject({ status: "fail", detail: "1920x1080, not 1080x1920" });
    const off = await shapeGate(sketch({ seconds: 8 }), m("good.mp4"), spawnRunner);
    expect(off.detail).toContain("6.00 s long, the sketch says 8.00 s");
  });
});

describe("holes", () => {
  it("passes moving content and fails a second of black, naming the second", async () => {
    expect(await holesGate(m("good.mp4"), spawnRunner)).toMatchObject({ status: "pass" });
    const r = await holesGate(m("black.mp4"), spawnRunner);
    expect(r.status).toBe("fail");
    expect(r.detail).toMatch(/^black for 1\.0\d s from 2\.50 s$/);
  });
});

describe("holds", () => {
  it("passes moving content", async () => {
    expect(await holdsGate(sketch(), m("good.mp4"), spawnRunner)).toMatchObject({ status: "pass" });
  });
  it("fails a held last 1.5 s that no beat declared", async () => {
    const r = await holdsGate(sketch(), m("held.mp4"), spawnRunner);
    expect(r.status).toBe("fail");
    expect(r.detail).toMatch(/still for 1\.5\d s from 4\.4\d s, no hold declared/);
    expect(r.detail).toMatch(/longest undeclared still 1\.5\d s/);
  });
  it("passes the same held frame once the beat declares hold 1.5, and fails it again at hold 1.0", async () => {
    const withHold = (hold: number): Sketch => sketch({ beats: BEATS.map((b) => (b.t === 4.5 ? { ...b, hold } : b)) });
    const ok = await holdsGate(withHold(1.5), m("held.mp4"), spawnRunner);
    expect(ok.status).toBe("pass");
    expect(ok.detail).toContain("1 declared hold stood");
    expect(await holdsGate(withHold(1.0), m("held.mp4"), spawnRunner)).toMatchObject({ status: "fail" });
  });
  it("fails a 6 s gap between beats from the data, and passes it with a hold on the beat before", async () => {
    const gap = (hold?: number): Sketch => sketch({ seconds: 9, beats: [{ t: 0, who: "unit-7", card: "idle", ...(hold === undefined ? {} : { hold }) }, { t: 6, who: "bolt", card: "turn", button: true }] });
    const r = await holdsGate(gap(), m("good.mp4"), spawnRunner);
    expect(r.status).toBe("fail");
    expect(r.detail).toContain("no beat for 6.00 s after 0.00 s");
    expect(await holdsGate(gap(6), m("good.mp4"), spawnRunner)).toMatchObject({ status: "pass" });
  });
});

describe("captions", () => {
  it("passes captions that stay up, and says what was not measured", () => {
    const r = captionsGate(sketch());
    expect(r.status).toBe("pass");
    expect(r.detail).toContain("timing and length from the sketch; drawn size is the stage's constant");
  });
  it("fails a caption replaced 0.3 s later, and one over 60 characters", () => {
    const quick = captionsGate(sketch({ beats: [{ t: 1, who: "unit-7", card: "idle", say: "Wait" }, { t: 1.3, who: "bolt", card: "turn", say: "No" }] }));
    expect(quick.status).toBe("fail");
    expect(quick.detail).toContain("the caption at 1.00 s is up 0.30 s");
    const long = captionsGate(sketch({ beats: [{ t: 0, who: "unit-7", card: "idle", say: "x".repeat(61) }] }));
    expect(long.detail).toContain("the caption at 0.00 s is 61 characters, over 60");
    // Six words need 2.1 s; 1.5 s is over the 1.2 s floor and still too short.
    const wordy = captionsGate(sketch({ beats: [{ t: 4.5, who: "unit-7", card: "idle", say: "one two three four five six" }] }));
    expect(wordy.detail).toContain("6 words need 2.10 s");
  });
});

describe("sound", () => {
  it("passes one stream at -14 LUFS with every sound licensed", async () => {
    const r = await soundGate(sketch(), m("good.mp4"), spawnRunner, shelf);
    expect(r.status).toBe("pass");
    expect(r.detail).toMatch(/^-1[34]\.\d LUFS, true peak -1\d\.\d dBTP, 1 audio stream; 2 shelf sounds/);
  });
  it("fails the mix 6 dB hot, naming the loudness", async () => {
    const r = await soundGate(sketch(), m("hot.mp4"), spawnRunner, shelf);
    expect(r.status).toBe("fail");
    expect(r.detail).toMatch(/^-[78]\.\d LUFS, outside -14 \+\/- 1\.0$/);
  });
  it("fails a hit whose shelf entry has no licence, and one that is not on the shelf, by id", async () => {
    const bare = await soundGate(sketch(), m("good.mp4"), spawnRunner, async () => [entry("hum", "bed"), entry("servo-short", "hit", { licence: " " })]);
    expect(bare).toMatchObject({ status: "fail", detail: "servo-short is on the shelf with no licence" });
    const gone = await soundGate(sketch(), m("good.mp4"), spawnRunner, async () => [entry("servo-short", "hit")]);
    expect(gone).toMatchObject({ status: "fail", detail: "hum is not on the shelf" });
  });
  it("fails two audio streams", async () => {
    const r = await soundGate(sketch(), m("two-audio.mp4"), spawnRunner, shelf);
    expect(r).toMatchObject({ status: "fail", detail: "2 audio streams, not 1" });
  });
  it("is unmeasured on the silent file, and when the shelf cannot be read", async () => {
    const silent = await soundGate(sketch(), m("silent.mp4"), spawnRunner, shelf);
    expect(silent.status).toBe("unmeasured");
    expect(silent.detail).toContain("no audio stream");
    const noShelf = await soundGate(sketch(), m("good.mp4"), spawnRunner, async () => {
      throw new RepError("readShelf is not built yet.");
    });
    expect(noShelf.status).toBe("unmeasured");
  });
});

describe("button", () => {
  it("passes one button in the last 3 s", () => {
    expect(buttonGate(sketch())).toMatchObject({ status: "pass", detail: "one button, at 4.50 s of 6.00 s" });
  });
  it("fails a walk-off with no button, an early button, and two buttons", () => {
    const walk = buttonGate(sketch({ beats: [...BEATS.slice(0, 2), { t: 5, who: "unit-7", card: "walk-off" }] }));
    expect(walk).toMatchObject({ status: "fail", detail: "no beat carries the button; the last beat is unit-7 walk-off at 5.00 s" });
    const early = buttonGate(sketch({ beats: [{ t: 0.5, who: "unit-7", card: "point", button: true }, { t: 5, who: "bolt", card: "turn" }] }));
    expect(early.status).toBe("fail");
    expect(early.detail).toContain("the button is at 0.50 s, outside the last 3 s (3.00 s to 6.00 s)");
    expect(buttonGate(sketch({ beats: BEATS.map((b) => ({ ...b, button: true as const })) })).detail).toContain("3 buttons");
  });
});

describe("a missing tool", () => {
  it("is unmeasured for every gate that reads the file, never pass", async () => {
    for (const r of [await shapeGate(sketch(), m("good.mp4"), noTool), await holesGate(m("good.mp4"), noTool), await holdsGate(sketch(), m("good.mp4"), noTool), await soundGate(sketch(), m("good.mp4"), noTool, shelf)]) {
      expect(r.status).toBe("unmeasured");
      expect(r.detail).toContain("did not start");
    }
  });
  it("still fails what the data alone refuses", async () => {
    const r = await holdsGate(sketch({ seconds: 9, beats: [{ t: 0, who: "unit-7", card: "idle" }, { t: 6, who: "bolt", card: "turn" }] }), m("good.mp4"), noTool);
    expect(r.status).toBe("fail");
  });
});

describe("runGates", () => {
  it("writes gates.json, every gate in order and green, `of` the file's sha256", async () => {
    putSketch("good", sketch(), { "short.mp4": m("good.mp4"), "animatic.mp4": m("silent.mp4") });
    const t0 = performance.now();
    const report = await runGatesWith("good", undefined, deps());
    goodWallMs = Math.round(performance.now() - t0);
    console.log(`rep gates: ${goodWallMs} ms for the seven gates on a 6 s 1080x1920 file`);
    expect(report.results.map((r) => r.gate)).toEqual([...GATES]);
    expect(report.results.map((r) => `${r.gate}:${r.status}`)).toEqual(GATES.map((g) => `${g}:pass`));
    expect(report.of).toBe(createHash("sha256").update(readFileSync(m("good.mp4"))).digest("hex"));
    expect(JSON.parse(readFileSync(gatesFile("good"), "utf8")) as GateReport).toEqual(report);
  }, 30_000);
  it("reads animatic.mp4 when there is no short, and its sound is unmeasured", async () => {
    putSketch("quiet", sketch(), { "animatic.mp4": m("silent.mp4") });
    const report = await runGatesWith("quiet", undefined, deps());
    expect(report.results.find((r) => r.gate === "sound")?.status).toBe("unmeasured");
    expect(report.results.filter((r) => r.status === "fail")).toEqual([]);
  }, 30_000);
  it("returns red gates and does not throw: a named file, a dirty lint, no kit", async () => {
    const report = await runGatesWith("good", m("black.mp4"), deps({ lint: () => ['"unit-13" is not in the cast'] }));
    // A second of black is also a second of nothing moving: the hole is refused twice, by `holes` and by `holds`.
    expect(report.results.filter((r) => r.status === "fail").map((r) => r.gate)).toEqual(["kit", "holes", "holds"]);
    const noKit = await runGatesWith(
      "good",
      undefined,
      deps({
        readKit: async () => {
          throw new RepError("readKit is not built yet.");
        },
      }),
    );
    expect(noKit.results[0]).toMatchObject({ gate: "kit", status: "unmeasured" });
  }, 30_000);
  it("throws RepError when the sketch or the file is not there", async () => {
    await expect(runGatesWith("nobody", undefined, deps())).rejects.toBeInstanceOf(RepError);
    putSketch("bare", sketch(), {});
    await expect(runGatesWith("bare", undefined, deps())).rejects.toThrow(/no short\.mp4 and no animatic\.mp4/);
    await expect(runGatesWith("good", m("absent.mp4"), deps())).rejects.toBeInstanceOf(RepError);
  });
});
