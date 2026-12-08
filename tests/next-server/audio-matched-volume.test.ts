// The hunt audition's level match: each take of a row plays at the volume that brings it down to the
// row's quietest MEASURED take; an unmeasured take plays at 1 and is never the reference.
import { describe, expect, it } from "vitest";

import { matchedVolume, quietest, rowVolume } from "../../lib/audio/matchedVolume.ts";

describe("rowVolume", () => {
  it("brings a louder take down to the quietest, never boosts the quietest", () => {
    const row = [-14, -16, -20];
    expect(rowVolume(-20, row)).toBe(1);
    expect(rowVolume(-14, row)).toBeCloseTo(10 ** (-6 / 20), 6);
    expect(rowVolume(-16, row)).toBeCloseTo(10 ** (-4 / 20), 6);
  });

  it("an unmeasured take plays at 1 and does not set the reference", () => {
    const row = [-14, null, -18];
    expect(quietest(row)).toBe(-18);
    expect(rowVolume(null, row)).toBe(1);
    expect(rowVolume(-14, row)).toBeCloseTo(10 ** (-4 / 20), 6);
  });

  it("a row with nothing measured plays everything at 1", () => {
    expect(quietest([null, null])).toBeNull();
    expect(rowVolume(-14, [null])).toBe(1);
    expect(rowVolume(null, [])).toBe(1);
  });

  it("is the master comparison's own math", () => {
    expect(rowVolume(-14, [-14, -16])).toBe(matchedVolume(-14, -16));
  });
});
