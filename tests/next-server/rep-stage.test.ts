// The Repertory's two doors, parse and lint (lib/rep/kit.ts). No browser here: the stage's render checks
// (ffprobe, purity, the stills) are run by hand through `rep.mts shoot`. Every disk read goes to a temp REP_ROOT.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { lintSketch, parseKit, parseSketch, readKit, readSketch } from "../../lib/rep/kit.ts";
import { RepError, type Beat, type Sketch } from "../../lib/rep/types.ts";
import { FIXTURE_KIT, FIXTURE_SKETCH } from "../../pipeline/rep/fixture-kit.mts";

const raw = (): Record<string, unknown> => JSON.parse(JSON.stringify(FIXTURE_SKETCH)) as Record<string, unknown>;
const withBeats = (f: (beats: Beat[]) => Beat[]): Sketch => ({ ...FIXTURE_SKETCH, beats: f([...FIXTURE_SKETCH.beats]) });
const refusal = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(RepError);
    return (e as Error).message;
  }
  throw new Error("nothing was refused");
};

describe("parseSketch", () => {
  it("reads the fixture back as itself", () => {
    expect(parseSketch(raw())).toEqual(FIXTURE_SKETCH);
  });

  it("refuses a beat with no t, naming the beat", () => {
    const x = raw();
    delete (x["beats"] as Record<string, unknown>[])[2]!["t"];
    expect(refusal(() => parseSketch(x))).toBe("beats[2].t is missing.");
  });

  it("names the first wrong field", () => {
    expect(refusal(() => parseSketch({ ...raw(), state: "done" }))).toMatch(/^state is not one of pitch, kept/);
    expect(refusal(() => parseSketch({ ...raw(), seconds: "6" }))).toBe("seconds is not a number.");
    expect(refusal(() => parseSketch({ ...raw(), pitch: { coldOpen: "x" } }))).toBe("pitch.button is missing.");
    expect(refusal(() => parseSketch({ ...raw(), set: "../kit" }))).toMatch(/^set "\.\.\/kit" is not an id/);
    expect(refusal(() => parseSketch({ ...raw(), beats: [] }))).toBe("beats is empty.");
    expect(refusal(() => parseSketch([]))).toBe("sketch is not an object.");
  });

  it("refuses a cam outside the two, and a button that is not true", () => {
    const cam = raw();
    (cam["beats"] as Record<string, unknown>[])[0]!["cam"] = "zoom";
    expect(refusal(() => parseSketch(cam))).toBe("beats[0].cam is not one of wide, cut-in.");
    const button = raw();
    (button["beats"] as Record<string, unknown>[])[0]!["button"] = false;
    expect(refusal(() => parseSketch(button))).toMatch(/^beats\[0\]\.button is not true/);
  });

  it("keeps the absent value absent", () => {
    const s = parseSketch(raw());
    expect("bed" in s).toBe(false);
    expect("say" in s.beats[1]!).toBe(false);
    expect("button" in s.beats[0]!).toBe(false);
  });
});

describe("parseKit", () => {
  it("reads the fixture kit back as itself", () => {
    expect(parseKit(JSON.parse(JSON.stringify(FIXTURE_KIT)))).toEqual(FIXTURE_KIT);
  });

  it("refuses a plate that leaves its set, a skin named house, a cast id twice", () => {
    const k = (): Record<string, unknown> => JSON.parse(JSON.stringify(FIXTURE_KIT)) as Record<string, unknown>;
    const plate = k();
    (plate["sets"] as { plates: string[] }[])[0]!.plates[0] = "../../secret.png";
    expect(refusal(() => parseKit(plate))).toMatch(/^kit\.sets\[0\]\.plates\[0\] /);
    expect(refusal(() => parseKit({ ...k(), skins: ["house"] }))).toMatch(/^kit\.skins names "house"/);
    const twice = k();
    (twice["cast"] as unknown[]).push((twice["cast"] as unknown[])[0]);
    expect(refusal(() => parseKit(twice))).toBe('kit.cast names "r1" twice.');
    expect(refusal(() => parseKit({ ...k(), cast: [{ id: "r1", name: "x", voice: { baseHz: 0, stepHz: 1, wave: "sine" }, cards: [] }] }))).toBe("kit.cast[0].voice.baseHz is not above 0.");
  });
});

describe("lintSketch", () => {
  it("finds the fixture clean", () => {
    expect(lintSketch(FIXTURE_SKETCH, FIXTURE_KIT)).toEqual([]);
  });

  it("refuses a seventh robot", () => {
    const lines = lintSketch(
      withBeats((b) => [...b.slice(0, 3), { t: 2, who: "r7", card: "stand", at: "door" }, ...b.slice(3)]),
      FIXTURE_KIT,
    );
    expect(lines).toEqual(['beat 3 (t 2): cast "r7" is not in the kit (cast: r1, r2, h1).']);
  });

  it("refuses two button beats, and none", () => {
    expect(lintSketch(withBeats((b) => b.map((x, i) => (i === 5 ? { ...x, button: true as const } : x))), FIXTURE_KIT)).toEqual(["2 button beats; a sketch has exactly one."]);
    expect(lintSketch(withBeats((b) => b.map(({ button: _b, ...x }) => x)), FIXTURE_KIT)).toEqual(["0 button beats; a sketch has exactly one."]);
  });

  it("names every unknown id at once", () => {
    const s: Sketch = {
      ...withBeats((b) => b.map((x, i) => (i === 1 ? { ...x, card: "wave", at: "roof", hit: "servo" } : x))),
      set: "counter",
      skin: "noir",
      bed: "lounge",
    };
    const lines = lintSketch(s, FIXTURE_KIT);
    expect(lines).toContain('skin "noir" is not in the kit (skins: house).');
    expect(lines).toContain('bed "lounge" is not on the shelf.');
    expect(lines).toContain('beat 1 (t 0.3): "h1" has no card "wave" (cards: stand, point, slump, look).');
    expect(lines).toContain('beat 1 (t 0.3): set "counter" has no mark "roof" (marks: door, counter, window).');
    expect(lines).toContain('beat 1 (t 0.3): hit "servo" is not on the shelf.');
    expect(lines).toHaveLength(5);
    expect(lintSketch({ ...FIXTURE_SKETCH, set: "moon" }, FIXTURE_KIT)).toEqual(['set "moon" is not in the kit (sets: counter).']);
  });

  it("accepts a skin the kit lists and a bed and hit on its shelf", () => {
    const kit = { ...FIXTURE_KIT, skins: ["noir"], beds: ["lounge"], hits: ["servo"] };
    const s: Sketch = { ...withBeats((b) => b.map((x, i) => (i === 1 ? { ...x, hit: "servo" } : x))), skin: "noir", bed: "lounge" };
    expect(lintSketch(s, kit)).toEqual([]);
  });

  it("refuses beats out of order, past the end, and a sketch outside 3 to 180 s", () => {
    const swapped = lintSketch(withBeats((b) => [b[0]!, b[2]!, b[1]!, ...b.slice(3)]), FIXTURE_KIT);
    expect(swapped).toEqual(["beat 2 (t 0.3): comes after beat 1 (t 1.3); beats ascend in t."]);
    expect(lintSketch(withBeats((b) => b.map((x, i) => (i === 6 ? { ...x, t: 6 } : x))), FIXTURE_KIT)).toEqual(["beat 6 (t 6): is at or past the sketch's 6 s."]);
    expect(lintSketch({ ...FIXTURE_SKETCH, seconds: 181 }, FIXTURE_KIT)).toEqual(["seconds is 181; a sketch runs 3 to 180 s."]);
    const short = lintSketch({ ...FIXTURE_SKETCH, seconds: 2.5 }, FIXTURE_KIT);
    expect(short[0]).toBe("seconds is 2.5; a sketch runs 3 to 180 s.");
    expect(short.length).toBeGreaterThan(1);
  });

  it("refuses a cast member who enters with no mark, and one with two beats on an instant", () => {
    expect(lintSketch(withBeats((b) => b.map(({ at: _at, ...x }, i) => (i === 3 ? x : b[i]!))), FIXTURE_KIT)).toEqual(['beat 3 (t 2.6): the first beat of "r2" names no mark (at).']);
    expect(lintSketch(withBeats((b) => [b[0]!, { t: 0, who: "r1", card: "look" }, ...b.slice(1)]), FIXTURE_KIT)).toEqual(['beat 1 (t 0): "r1" already has a beat at t 0.']);
  });
});

describe("readKit and readSketch", () => {
  let root = "";
  const before = process.env["REP_ROOT"];
  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), "rep-"));
    process.env["REP_ROOT"] = root;
  });
  afterAll(() => {
    if (before === undefined) delete process.env["REP_ROOT"];
    else process.env["REP_ROOT"] = before;
    rmSync(root, { recursive: true, force: true });
  });

  it("says where the kit and the sketch are not", async () => {
    await expect(readKit()).rejects.toThrow(/^There is no kit at .*kit\.json\.$/);
    await expect(readSketch("sk-fixture")).rejects.toThrow(/^There is no sketch at .*sketch\.json\.$/);
    await expect(readSketch("../kit")).rejects.toBeInstanceOf(RepError);
  });

  it("reads both from REP_ROOT, and refuses a sketch living under another id", async () => {
    mkdirSync(path.join(root, "kit"), { recursive: true });
    writeFileSync(path.join(root, "kit", "kit.json"), JSON.stringify(FIXTURE_KIT));
    for (const dir of ["sk-fixture", "sk-other"]) {
      mkdirSync(path.join(root, "sketches", dir), { recursive: true });
      writeFileSync(path.join(root, "sketches", dir, "sketch.json"), JSON.stringify(FIXTURE_SKETCH));
    }
    expect(await readKit()).toEqual(FIXTURE_KIT);
    expect(lintSketch(await readSketch("sk-fixture"), await readKit())).toEqual([]);
    await expect(readSketch("sk-other")).rejects.toThrow(/says its id is "sk-fixture", and it lives in "sk-other"/);
    writeFileSync(path.join(root, "kit", "kit.json"), "{ not json");
    await expect(readKit()).rejects.toThrow(/is not JSON/);
  });
});
