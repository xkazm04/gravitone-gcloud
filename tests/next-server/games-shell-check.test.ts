// THE SUMS OF THE MENU CHECK (lib/games/shellCheck.ts) on pixels made here, so each answer is known before it is asked. The
// browser's half is proved by `node pipeline/game-shell.mts <slug> --prove`.
import { describe, expect, it } from "vitest";

import { apart, coverage, either, FLOOR, grouped, lineOf, readInk, type Finding, type Glyph, type Pixels } from "../../lib/games/shellCheck.ts";

type Rgb = readonly [number, number, number];
const [W, H] = [40, 20];
const MAGENTA: Rgb = [255, 0, 255];
const GREEN: Rgb = [0, 255, 0];
/** Two "characters", a 6 x 10 block each, at x 4 and x 20. */
const GLYPHS: readonly Glyph[] = [4, 20].map((left, i) => ({ c: "ab"[i] ?? "", box: { left, top: 5, width: 6, height: 10 }, ink: 60 }));
const inGlyph = (x: number, y: number): boolean => GLYPHS.some(({ box }) => x >= box.left && x < box.left + box.width && y >= box.top && y < box.top + box.height);
function paint(at: (x: number, y: number) => Rgb): Pixels {
  const data = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) data.set(at(x, y), (y * W + x) * 3);
  return { width: W, height: H, data };
}
/** The three photographs of words in `ink` on `ground`, with `cut` taking ink away. */
function words(ink: Rgb, ground: Rgb, cut: (x: number, y: number) => boolean = () => false, opacity = 1) {
  const mix = (g: number, c: number): number => Math.round(g + (c - g) * opacity);
  const mixed = (c: Rgb): Rgb => [mix(ground[0], c[0]), mix(ground[1], c[1]), mix(ground[2], c[2])];
  const filled = (c: Rgb): Pixels => paint((x, y) => (inGlyph(x, y) && !cut(x, y) ? mixed(c) : ground));
  return { a: filled(ink), b: paint(() => ground), k: filled(MAGENTA), g: filled(GREEN) };
}
const read = (w: ReturnType<typeof words>) => readInk(w.a, w.b, coverage(w.b, w.k, MAGENTA), GLYPHS);

describe("words on the glass", () => {
  it("reads white on black as whole and at 21 to 1", () => {
    const ink = read(words([255, 255, 255], [0, 0, 0]));
    expect(ink?.painted.share).toBeCloseTo(1, 1);
    expect(ink?.contrast?.ratio).toBeCloseTo(21, 0);
  });
  it("finds grey on grey painted and unreadable: two answers, not one", () => {
    const ink = read(words([120, 120, 120], [110, 110, 110]));
    expect(ink?.painted.share).toBeGreaterThan(FLOOR.painted);
    expect(ink?.contrast?.ratio).toBeLessThan(1.3);
  });
  it("takes words the colour of their ground as painted, since the key shows them", () => expect(read(words([0, 0, 0], [0, 0, 0]))).toMatchObject({ painted: { share: 1 }, contrast: { ratio: 1 } }));
  it("names the character that is cut, and does not judge the cut one's contrast", () => {
    const ink = read(words([255, 255, 255], [0, 0, 0], (x, y) => x >= 20 && y >= 9));
    expect(ink?.painted).toMatchObject({ c: "b" });
    expect(ink?.painted.share).toBeCloseTo(0.4, 1);
    expect(ink?.contrast).toBeUndefined();
  });
  it("says nothing is painted where nothing is", () => expect(read(words([255, 255, 255], [0, 0, 0], () => true))?.painted.share).toBe(0));
  it("reads faded words by what is seen of them", () => {
    const ink = read(words([255, 255, 255], [0, 0, 0], () => false, 0.3));
    expect(ink?.painted.share).toBeCloseTo(1, 1);
    expect(ink?.contrast?.ratio).toBeLessThan(4.5);
  });
  it("asks the other key on a ground of the first one's colour", () => {
    const w = words([255, 255, 255], MAGENTA);
    expect(read(w)?.painted.share).toBe(0);
    expect(readInk(w.a, w.b, either(coverage(w.b, w.k, MAGENTA), coverage(w.b, w.g, GREEN)), GLYPHS)?.painted.share).toBeCloseTo(1, 1);
  });
  it("counts other words laid over a character against its own ink", () => {
    const w = words([255, 255, 255], [0, 0, 0]);
    const others = (p: number): number => (p % W >= 20 && p % W < 23 ? 1 : 0);
    expect(readInk(w.a, w.b, coverage(w.b, w.k, MAGENTA), GLYPHS, others)?.written).toEqual({ c: "b", share: 0.5 });
  });
});

describe("what is in hand", () => {
  const bar = (dx: number, c: Rgb = [255, 255, 255]): Pixels => paint((x) => (x >= 10 + dx && x < 14 + dx ? c : [0, 0, 0]));
  it("is not told apart by standing a pixel over", () => expect(apart(bar(0), bar(1))).toBe(0));
  it("is told apart by a mark the other lacks", () => expect(apart(bar(0), paint(() => [0, 0, 0]))).toBe(4 * H));
  it("is not told apart by a shade under 3 to 1", () => expect(apart(bar(0, [255, 255, 255]), bar(0, [190, 190, 190]))).toBe(0));
  it("leaves out what was off the glass", () => expect(apart({ ...bar(0), there: new Uint8Array(W * H) }, paint(() => [0, 0, 0]))).toBe(0));
});

it("one row per fault and part, with the worst of it and how many share it", () => {
  const f = (value: number, name: string, page = "load"): Finding => ({ kind: "contrast", page, device: "tv", size: 1, element: `.label "${name}"`, say: `${value}:1`, value, worse: "less" });
  const rows = grouped([f(4, "One"), f(2, "Two"), f(3, "Three"), f(4, "One", "save")]);
  expect(rows.map((r) => [r.page, r.value, r.times])).toEqual([["load", 2, 3], ["save", 4, 1]]);
  expect(lineOf(rows[0] ?? { ...f(0, ""), times: 1 })).toContain('.label "Two": 2:1 (worst of 3)');
});
