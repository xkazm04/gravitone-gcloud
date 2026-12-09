import { describe, expect, it } from "vitest";
import { COMPACT_DEFAULT_MB, compactIsWorthIt, compactPassOne, compactPassTwo, compactVideoKbps } from "../../lib/sound/mv/compact";

describe("the size-bound copy of a music video", () => {
  it("spends what the target leaves after the copied audio", () => {
    // 55 MiB over 302 s is 1527.7 kb/s for the file; 1.5% held back, 196 kb/s of audio copied
    expect(compactVideoKbps(55, 302, 196_000)).toBe(1308);
    // a shorter track gets more per second, the file the same size
    expect(compactVideoKbps(55, 182, 196_000)).toBeGreaterThan(2200);
  });

  it("lands every length of the album inside 50-60 MiB", () => {
    for (const durationS of [182, 200, 254, 302]) {
      const audioBps = 196_000;
      const bytes = ((compactVideoKbps(COMPACT_DEFAULT_MB, durationS, audioBps) * 1000 + audioBps) * durationS) / 8;
      expect(bytes / 1048576).toBeGreaterThan(50);
      expect(bytes / 1048576).toBeLessThan(COMPACT_DEFAULT_MB);
    }
  });

  it("refuses a target it cannot compute and never returns a bitrate below 1", () => {
    expect(() => compactVideoKbps(0, 200, 196_000)).toThrow();
    expect(() => compactVideoKbps(55, 0, 196_000)).toThrow();
    expect(compactVideoKbps(1, 3600, 320_000)).toBe(1);
  });

  it("leaves a source alone that is already inside the target", () => {
    expect(compactIsWorthIt(40 * 1048576, 55)).toBe(false);
    expect(compactIsWorthIt(94_885_544, 55)).toBe(true);
  });

  it("copies the sound and re-encodes only the picture", () => {
    const pass = { src: "in.mp4", out: "out.mp4.part", passlog: "log/pass", videoKbps: 1308, tune: "animation" };
    const one = compactPassOne(pass);
    const two = compactPassTwo(pass);
    expect(one).toContain("-an");
    expect(one.slice(-3)).toEqual(["-f", "null", "-"]);
    expect(two.join(" ")).toContain("-c:a copy");
    expect(two.join(" ")).toContain("-b:v 1308k");
    expect(two.join(" ")).toContain("-tune animation");
    expect(two.at(-1)).toBe("out.mp4.part");
    // the two passes must agree on the encoder settings, or the second reads a log it cannot use
    const settings = (a: string[]) => a.slice(a.indexOf("-c:v"), a.indexOf("-pass")).join(" ");
    expect(settings(one)).toBe(settings(two));
    expect(compactPassTwo({ src: "in.mp4", out: "out.mp4.part", passlog: "log/pass", videoKbps: 1308 }).includes("-tune")).toBe(false);
  });
});
