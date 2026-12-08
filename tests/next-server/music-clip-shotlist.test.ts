import { describe, expect, it } from "vitest";

import { checkList, expandPlan, type ShotPlanV1 } from "@/lib/music-clip/shotlist";
import { fixtureTimeline } from "@/lib/music-clip/fixtures/timeline";

// The operator's rule for Break the Sequence (2026-10-30): no shot over 3 s.
describe("shot plan -> shot list", () => {
  const tl = fixtureTimeline();
  const plan = (unit: "bar" | "half" | "beat", units = 1, max = 3): ShotPlanV1 => ({
    v: 1,
    maxShotS: max,
    sections: tl.sections.map((s) => ({ sectionId: s.id, unit, shots: [{ set: "a", cam: "wide", note: "x", units }, { set: "b", cam: "close", note: "y" }] })),
  });

  it("covers the track end to end, cuts on the grid, every shot under the ceiling", () => {
    const { list, errors } = expandPlan(plan("bar"), tl);
    expect(errors).toEqual([]);
    expect(list.shots[0].startS).toBe(0);
    expect(Math.abs(list.shots.at(-1)!.endS - tl.track.durationS)).toBeLessThan(0.05);
    const beatTimes = new Set(tl.beats.map((b) => b.t.toFixed(3)));
    const sectionEdges = new Set(tl.sections.flatMap((s) => [s.startS.toFixed(3), s.endS.toFixed(3)]));
    for (const s of list.shots) expect(beatTimes.has(s.startS.toFixed(3)) || sectionEdges.has(s.startS.toFixed(3))).toBe(true);
  });

  it("refuses a plan whose shots break the ceiling, naming them", () => {
    const { errors } = expandPlan(plan("bar", 2), tl); // two bars at 120 BPM = 4 s
    expect(errors.some((e) => /over the 3 s ceiling/.test(e))).toBe(true);
  });

  it("a one-take section is a single shot over the ceiling, and only that section is exempt", () => {
    const p = plan("bar");
    p.sections[0] = { ...p.sections[0], oneTake: true };
    const { list, errors } = expandPlan(p, tl);
    expect(errors).toEqual([]);
    const first = list.shots.filter((s) => s.sectionId === tl.sections[0].id);
    expect(first).toHaveLength(1);
    expect(first[0].oneTake).toBe(true);
    expect(first[0].endS).toBeCloseTo(tl.sections[0].endS, 3);
    expect(list.shots.filter((s) => s.oneTake)).toHaveLength(1);
  });

  it("a tail take is the section's last units as one shot; the cycle fills before it", () => {
    const p = plan("bar");
    const last = tl.sections.length - 1;
    p.sections[last] = { ...p.sections[last], tailTake: { set: "end", cam: "crane", note: "the ending", units: 2 } };
    const { list, errors } = expandPlan(p, tl);
    expect(errors).toEqual([]);
    const sec = list.shots.filter((s) => s.sectionId === tl.sections[last].id);
    const tail = sec.at(-1)!;
    expect(tail.set).toBe("end");
    expect(tail.oneTake).toBe(true);
    expect(tail.endS).toBeCloseTo(tl.sections[last].endS, 3);
    expect(sec.slice(0, -1).every((s) => !s.oneTake && s.set !== "end")).toBe(true);
    expect(sec.at(-2)!.endS).toBe(tail.startS);
  });

  it("refuses an unknown cam and an unplanned section", () => {
    const p = plan("bar");
    (p.sections[0].shots[0] as { cam: string }).cam = "dolly-zoom";
    p.sections.pop();
    const { errors } = expandPlan(p, tl);
    expect(errors.some((e) => /cam "dolly-zoom"/.test(e))).toBe(true);
    expect(errors.some((e) => /has no plan/.test(e))).toBe(true);
  });

  it("variants count each set/cam pair across the film", () => {
    const { list } = expandPlan(plan("bar"), tl);
    const a = list.shots.filter((s) => s.set === "a").map((s) => s.variant);
    expect(a).toEqual(a.map((_, i) => i));
  });

  it("checkList flags a gap", () => {
    const { list } = expandPlan(plan("bar"), tl);
    list.shots[1] = { ...list.shots[1], startS: list.shots[1].startS + 0.1 };
    expect(checkList(list, tl).some((e) => /gap or overlap/.test(e))).toBe(true);
  });

  it("checkList names a one-second window with more than three cuts", () => {
    const { list } = expandPlan(plan("bar"), tl);
    const clean = checkList(list, tl);
    expect(clean.some((e) => /cut rate/.test(e))).toBe(false);
    // Five shots of 0.2 s from 4 s: cuts at 4, 4.2, 4.4, 4.6, 4.8 inside one second.
    const at = 4;
    const strobe = [
      ...list.shots.filter((s) => s.endS <= at),
      ...[0, 1, 2, 3, 4].map((k) => ({ ...list.shots[0], id: `x-${k}`, startS: at + k * 0.2, endS: at + (k + 1) * 0.2 })),
      ...list.shots.filter((s) => s.startS >= at + 1).map((s, k) => (k === 0 ? { ...s, startS: at + 1 } : s)),
    ];
    const errors = checkList({ ...list, shots: strobe }, tl).filter((e) => /cut rate/.test(e));
    expect(errors).toEqual(["cut rate: 5 cuts in the second from 4 s, over the 3 per second limit"]);
  });

  it("three cuts in a second (4, 4.4, 4.8 s; the fourth lands at 5.2 s) is the limit, not over it", () => {
    const { list } = expandPlan(plan("bar"), tl);
    const at = 4;
    const edge = [
      ...list.shots.filter((s) => s.endS <= at),
      ...[0, 1, 2, 3].map((k) => ({ ...list.shots[0], id: `y-${k}`, startS: at + k * 0.4, endS: at + (k + 1) * 0.4 })),
      ...list.shots.filter((s) => s.startS >= at + 1.6).map((s, k) => (k === 0 ? { ...s, startS: at + 1.6 } : s)),
    ];
    expect(checkList({ ...list, shots: edge }, tl).filter((e) => /cut rate/.test(e))).toEqual([]);
  });
});
