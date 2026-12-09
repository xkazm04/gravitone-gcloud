// THE PICTURE BANK'S RANK (spark dating-sim WP-C): only a filed shot with the same hard key (place, people, framing, time)
// is a candidate; the rest are ordered by the action's words, an equal pose and weather adding a little; at most three.

import { describe, expect, it } from "vitest";

import { BANK_MAX, canShare, hardKey, rankShots, shotScore, type BankEntry, type ShotCard } from "../src/gameBank.ts";

const SHOT: ShotCard = { locationId: "cafe", roleIds: ["lena", "you"], framing: "two", action: "Lena laughs over coffee at the window table" };

let n = 0;
function entry(shot: Partial<ShotCard>, over: Partial<BankEntry> = {}): BankEntry {
  n += 1;
  return { id: `b-${n}`, blobSha: "a".repeat(64), shot: { ...SHOT, ...shot }, prompt: "p", at: "2026-12-09T10:00:00.000Z", uses: 0, from: "live", ...over };
}

describe("rankShots", () => {
  it("keeps only entries of the same place, people and framing, with no clash of time", () => {
    const same = entry({ action: "Lena laughs at the window" });
    const otherPlace = entry({ locationId: "park" });
    const otherFraming = entry({ framing: "close" });
    const otherTime = entry({ time: "night" });
    const otherPeople = entry({ roleIds: ["lena"] });
    const out = rankShots({ ...SHOT, time: "dusk" }, [otherPlace, same, otherFraming, otherTime, otherPeople]);
    expect(out.map((r) => r.entry.id)).toEqual([same.id]);
  });

  it("lets a picture with no time stand for a shot with one, but never two different times", () => {
    const timed: ShotCard = { ...SHOT, time: "dawn" };
    const untimed = entry({ action: SHOT.action });
    const night = entry({ action: SHOT.action, time: "night" });
    const dawn = entry({ action: SHOT.action, time: "dawn" });
    expect(canShare(timed, untimed.shot)).toBe(true);
    expect(canShare(timed, night.shot)).toBe(false);
    expect(rankShots(timed, [untimed, night, dawn]).map((r) => r.entry.id).sort()).toEqual([dawn.id, untimed.id].sort());
  });

  it("reads role order as the same people", () => {
    expect(hardKey({ ...SHOT, roleIds: ["you", "lena"] })).toBe(hardKey(SHOT));
  });

  it("orders by shared words, best first, scores in 0..1", () => {
    const far = entry({ action: "The waiter brings the bill" });
    const near = entry({ action: "Lena laughing over her coffee by the window" });
    const mid = entry({ action: "Lena sips coffee" });
    const out = rankShots(SHOT, [far, mid, near]);
    expect(out.map((r) => r.entry.id)).toEqual([near.id, mid.id, far.id]);
    for (const r of out) expect(r.score).toBeGreaterThanOrEqual(0);
    for (const r of out) expect(r.score).toBeLessThanOrEqual(1);
    expect(out[0]?.score).toBeGreaterThan(out[1]?.score ?? 1);
  });

  it("an equal pose and an equal weather break an even word match", () => {
    const shot: ShotCard = { ...SHOT, pose: "glad", weather: "rain" };
    const plain = entry({ action: SHOT.action });
    const posed = entry({ action: SHOT.action, pose: "glad" });
    const both = entry({ action: SHOT.action, pose: "glad", weather: "rain" });
    expect(rankShots(shot, [plain, posed, both]).map((r) => r.entry.id)).toEqual([both.id, posed.id, plain.id]);
    expect(shotScore(shot, both.shot)).toBeCloseTo(1, 5);
  });

  it("returns at most BANK_MAX.candidates", () => {
    const many = Array.from({ length: 7 }, () => entry({}));
    expect(rankShots(SHOT, many)).toHaveLength(BANK_MAX.candidates);
  });

  it("ties go to the entry used most, then the lower id", () => {
    const a = entry({}, { id: "b-20" });
    const b = entry({}, { id: "b-3" });
    const c = entry({}, { id: "b-9", uses: 4 });
    expect(rankShots(SHOT, [a, b, c]).map((r) => r.entry.id)).toEqual(["b-9", "b-3", "b-20"]);
  });

  it("an empty bank has no candidates", () => {
    expect(rankShots(SHOT, [])).toEqual([]);
  });
});
