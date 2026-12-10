// The Repertory's cards: the keyer on sharp-made fixtures, and the image turn with a FAKE drawer - no test here
// makes a real turn, and every one works in a temp REP_ROOT.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { drawCard, drawSheet, isoWeek, readAllTurns, readTurns, type Drawer } from "../../lib/rep/draw.ts";
import { keyCard } from "../../lib/rep/key.ts";
import { cardFile, castDir, imageTurnsFile, kitDir } from "../../lib/rep/paths.ts";
import { RepError } from "../../lib/rep/types.ts";

const W = 400;
const H = 600;
const BLUE = "#1e3cdc";
// The figure: an ellipse 160x400 at the centre, so its box is x 120..280, y 100..500.
const FIG = { cx: 200, cy: 300, rx: 80, ry: 200 };

/** A blue figure with an antialiased edge on `ground`, plus one 5x5 speck far from it. */
async function fixture(ground: string, o: { cx?: number; speck?: boolean } = {}): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${ground}"/><ellipse cx="${o.cx ?? FIG.cx}" cy="${FIG.cy}" rx="${FIG.rx}" ry="${FIG.ry}" fill="${BLUE}"/>${o.speck === false ? "" : `<rect x="20" y="560" width="5" height="5" fill="${BLUE}"/>`}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function pixels(png: Buffer): Promise<{ data: Buffer; n: number }> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, n: info.width * info.height };
}

describe("keyCard", () => {
  for (const [name, ground, key, dominant] of [
    ["the exact green", "#00ff00", undefined, (r: number, g: number, b: number) => g > Math.max(r, b)],
    ["the seat's off green", "#08f510", undefined, (r: number, g: number, b: number) => g > Math.max(r, b)],
    ["the exact magenta", "#ff00ff", "#ff00ff", (r: number, g: number, b: number) => Math.min(r, b) > g],
    ["an off magenta", "#f510f0", "#ff00ff", (r: number, g: number, b: number) => Math.min(r, b) > g],
  ] as const) {
    it(`keys ${name}: no key colour left on the figure, trimmed to it, the speck gone`, async () => {
      const k = await keyCard(await fixture(ground), key === undefined ? {} : { key });
      // within 3 px of the figure on each side
      expect(Math.abs(k.width - FIG.rx * 2)).toBeLessThanOrEqual(6);
      expect(Math.abs(k.height - FIG.ry * 2)).toBeLessThanOrEqual(6);
      const { data, n } = await pixels(k.png);
      let solid = 0;
      let clear = 0;
      let spilled = 0;
      for (let i = 0; i < n; i++) {
        const a = data[i * 4 + 3]!;
        if (a === 255) solid++;
        if (a === 0) clear++;
        if (a > 8 && dominant(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!)) spilled++;
      }
      expect(spilled).toBe(0);
      // the ellipse fills pi/4 of its box: the inside is solid and the corners are clear
      expect(solid / n).toBeGreaterThan(0.7);
      expect(clear / n).toBeGreaterThan(0.15);
    });
  }

  it("refuses a figure on the picture's edge, and names the edge", async () => {
    await expect(keyCard(await fixture("#00ff00", { cx: 40, speck: false }))).rejects.toThrow(/cut off at the left edge/);
    await expect(keyCard(await fixture("#ff00ff", { cx: 380, speck: false }), { key: "#ff00ff" })).rejects.toThrow(/cut off at the right edge/);
    await expect(keyCard(await fixture("#00ff00", { cx: 40 }))).rejects.toBeInstanceOf(RepError);
  });

  it("refuses a picture that was not drawn on the key", async () => {
    await expect(keyCard(await fixture("#ff00ff"))).rejects.toThrow(/border is #ff00ff, not the key #00ff00/);
    await expect(keyCard(await fixture("#00ff00"), { key: "#808080" })).rejects.toThrow(/cannot be a key colour/);
  });
});

describe("drawCard", () => {
  let root: string;
  const CHART = "# R-7\r\nA squat delivery robot: one round amber eye, a dented orange shell, two short treads.\r\nIts left antenna is bent.";
  const NOT_HAVE = "No human face, no skin, no hair, no clothes, no hands with five fingers.";
  const STATE = "It holds a parcel over its head with both arms.";

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "rep-"));
    process.env["REP_ROOT"] = root;
    delete process.env["REP_TURN_CAP"];
    mkdirSync(castDir("r7"), { recursive: true });
    writeFileSync(path.join(castDir("r7"), "chart.md"), `${CHART}\n`);
    writeFileSync(path.join(castDir("r7"), "not-have.txt"), `${NOT_HAVE}\n`);
  });
  afterEach(() => {
    delete process.env["REP_ROOT"];
    delete process.env["REP_TURN_CAP"];
    rmSync(root, { recursive: true, force: true });
  });

  const fake = (ground = "#08f510"): { draw: Drawer; calls: Parameters<Drawer>[0][] } => {
    const calls: Parameters<Drawer>[0][] = [];
    return { calls, draw: async (req) => (calls.push(req), { png: new Uint8Array(await fixture(ground)) }) };
  };
  const ledger = (): unknown[] => readFileSync(imageTurnsFile(), "utf8").trim().split("\n").map((l) => JSON.parse(l) as unknown);

  it("writes the card, the raw turn and one ledger line; the prompt carries identity and not-have verbatim and the state once", async () => {
    const f = fake();
    const r = await drawCard({ cast: "r7", pose: "lift", skin: "house", state: STATE, style: "Flat cel shading, thick ink line.", sketch: "s01" }, { draw: f.draw });
    expect(r.file).toBe(cardFile("house", "r7", "lift"));
    expect((await sharp(r.file).metadata()).hasAlpha).toBe(true);
    expect((await sharp(path.join(path.dirname(r.file), "lift.raw.png")).metadata()).width).toBe(W);

    expect(f.calls).toHaveLength(1);
    const { prompt, aspect, refs } = f.calls[0]!;
    expect(aspect).toBe("9:16");
    expect(refs).toHaveLength(0);
    expect(prompt.startsWith(CHART)).toBe(true);
    expect(prompt).toContain(NOT_HAVE);
    expect(prompt.split(STATE)).toHaveLength(2);
    expect(prompt.indexOf(CHART)).toBeLessThan(prompt.indexOf(NOT_HAVE));
    expect(prompt.indexOf(NOT_HAVE)).toBeLessThan(prompt.indexOf(STATE));
    expect(prompt.indexOf(STATE)).toBeLessThan(prompt.indexOf("Flat cel shading"));
    expect(prompt).toContain("#00ff00");

    const lines = ledger();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ what: "cast/r7/cards/lift", skin: "house", sketch: "s01", ok: true });
    expect(await readTurns()).toHaveLength(1);
  });

  it("a turn the seat fails is still one ledger line, ok false, and no card", async () => {
    const draw: Drawer = async () => {
      throw new Error("codex exited 1: usage limit reached");
    };
    await expect(drawCard({ cast: "r7", pose: "lift", skin: "house", state: STATE }, { draw })).rejects.toThrow(/did not draw cast\/r7\/cards\/lift: codex exited 1: usage limit reached/);
    expect(ledger()).toHaveLength(1);
    expect(ledger()[0]).toMatchObject({ ok: false, what: "cast/r7/cards/lift" });
    expect((ledger()[0] as Record<string, unknown>)["sketch"]).toBeUndefined();
    expect(existsSync(cardFile("house", "r7", "lift"))).toBe(false);
  });

  it("a figure the keyer refuses is a counted turn with its raw kept and no card", async () => {
    const draw: Drawer = async () => ({ png: new Uint8Array(await fixture("#00ff00", { cx: 40, speck: false })) });
    await expect(drawCard({ cast: "r7", pose: "lift", skin: "house", state: STATE }, { draw })).rejects.toThrow(/cut off at the left edge/);
    expect(ledger()[0]).toMatchObject({ ok: false });
    expect(existsSync(path.join(path.dirname(cardFile("house", "r7", "lift")), "lift.raw.png"))).toBe(true);
    expect(existsSync(cardFile("house", "r7", "lift"))).toBe(false);
  });

  it("at the week's cap it refuses with the count and the cap, and the drawer is never called", async () => {
    const f = fake();
    process.env["REP_TURN_CAP"] = "2";
    // a turn of an earlier week does not count against this one
    mkdirSync(path.dirname(imageTurnsFile()), { recursive: true });
    writeFileSync(imageTurnsFile(), `${JSON.stringify({ at: "2026-01-05T10:00:00.000Z", what: "cast/r7/sheet", skin: "house", ok: true, seconds: 60 })}\n`);
    await drawCard({ cast: "r7", pose: "a", skin: "house", state: STATE }, { draw: f.draw });
    await drawCard({ cast: "r7", pose: "b", skin: "house", state: STATE }, { draw: f.draw });
    await expect(drawCard({ cast: "r7", pose: "c", skin: "house", state: STATE }, { draw: f.draw })).rejects.toThrow(/^2 of 2 image turns are used in \d{4}-W\d{2}/);
    expect(f.calls).toHaveLength(2);
    expect(await readAllTurns()).toHaveLength(3);
    expect(await readTurns()).toHaveLength(2);
  });

  it("attaches the skin's sheet as the only reference, reads the skin's style, and keys the cast's own key colour", async () => {
    const skin = path.join(kitDir(), "skins", "noir");
    mkdirSync(path.join(skin, "cast", "r7"), { recursive: true });
    writeFileSync(path.join(skin, "style.txt"), "Black and white, hard shadow.\n");
    writeFileSync(path.join(castDir("r7"), "key.txt"), "#FF00FF\n");
    const sheet = fake();
    const s = await drawSheet({ cast: "r7", skin: "noir" }, { draw: sheet.draw });
    expect(s.file).toBe(path.join(skin, "cast", "r7", "sheet.png"));
    expect(sheet.calls[0]!.aspect).toBe("16:9");
    expect(sheet.calls[0]!.prompt).toContain(CHART);

    const f = fake("#f510f0");
    const r = await drawCard({ cast: "r7", pose: "lift", skin: "noir", state: STATE }, { draw: f.draw });
    expect(r.file).toBe(cardFile("noir", "r7", "lift"));
    expect(f.calls[0]!.refs).toHaveLength(1);
    expect(Buffer.from(f.calls[0]!.refs[0]!).equals(readFileSync(s.file))).toBe(true);
    expect(f.calls[0]!.prompt).toContain("Black and white, hard shadow.");
    expect(f.calls[0]!.prompt).toContain("#ff00ff pure magenta");
    expect(ledger().map((l) => (l as { what: string }).what)).toEqual(["cast/r7/sheet", "cast/r7/cards/lift"]);
  });

  it("refuses before any turn when the cast has no identity block or no not-have line", async () => {
    const f = fake();
    rmSync(path.join(castDir("r7"), "not-have.txt"));
    await expect(drawCard({ cast: "r7", pose: "lift", skin: "house", state: STATE }, { draw: f.draw })).rejects.toThrow(/no not-have line/);
    await expect(drawCard({ cast: "nobody", pose: "lift", skin: "house", state: STATE }, { draw: f.draw })).rejects.toThrow(/no identity block/);
    await expect(drawCard({ cast: "r7", pose: "lift", skin: "house", state: "  " }, { draw: f.draw })).rejects.toThrow(/needs its state/);
    expect(f.calls).toHaveLength(0);
    expect(existsSync(imageTurnsFile())).toBe(false);
  });

  it("an ISO week owns its Thursday's year", () => {
    expect(isoWeek(new Date("2026-12-06T12:00:00Z"))).toBe("2026-W49");
    expect(isoWeek(new Date("2027-01-01T12:00:00Z"))).toBe("2026-W53");
    expect(isoWeek(new Date("2024-12-30T12:00:00Z"))).toBe("2025-W01");
  });
});
