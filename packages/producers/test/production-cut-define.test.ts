import { describe, expect, it } from "vitest";

import { ASSEMBLE_STEP, cutPlan, LAND_STEP, LAY_STEP, laysAudio, parseCutRequest } from "../src/production-cut/define.ts";

// A production's final cut as steps, pure (spark concept-casting-stages S5): the door assembles, lays audio only when it
// has lines or a bed, and lands; a resumed job plans only what it has not booked. The bound job is
// tests/next-server/production-cut.test.ts.

const est = { seconds: 60, usd: 0 };
const blob = { sha256: "a".repeat(64), bytes: 4, mime: "video/mp4" };
const audio = { sha256: "b".repeat(64), bytes: 4, mime: "audio/wav" };
const booked = (...names: string[]) => new Map(names.map((n) => [n, {} as never]));

const request = (over: Record<string, unknown> = {}) => {
  const r = parseCutRequest({ productionId: "prdn:the-toll", cutId: "cut-1", format: "trailer", aspect: "16:9", takes: [{ takeId: "take-1", video: blob, durationS: 5 }], lines: [], silence: false, estimates: { assemble: est, lay: est }, by: "op", ...over });
  if (!r.ok) throw r.error;
  return r.value;
};

describe("the cut plan", () => {
  it("a bare trailer assembles and lands: nothing to lay", () => {
    const r = request();
    expect(laysAudio(r)).toBe(false);
    expect(cutPlan(r, booked()).map((s) => s.name)).toEqual([ASSEMBLE_STEP, LAND_STEP]);
  });

  it("a dub line or a bed adds the lay step, between assemble and land", () => {
    const withLine = request({ lines: [{ roleId: "r1", name: "Lead", line: "hello", audio }] });
    expect(cutPlan(withLine, booked()).map((s) => s.name)).toEqual([ASSEMBLE_STEP, LAY_STEP, LAND_STEP]);
    const withBed = request({ bed: audio });
    expect(cutPlan(withBed, booked()).map((s) => s.name)).toEqual([ASSEMBLE_STEP, LAY_STEP, LAND_STEP]);
  });

  it("a resumed job plans only what it has not booked", () => {
    const r = request({ lines: [{ roleId: "r1", name: "Lead", line: "hello", audio }] });
    expect(cutPlan(r, booked(ASSEMBLE_STEP)).map((s) => s.name)).toEqual([LAY_STEP, LAND_STEP]);
    expect(cutPlan(r, booked(ASSEMBLE_STEP, LAY_STEP)).map((s) => s.name)).toEqual([LAND_STEP]);
  });

  it("a remix has no assemble step: it lays over an earlier cut's picture and lands", () => {
    const r = request({ assembled: { video: blob, durationS: 5, cutId: "cut-1" }, cutId: "cut-2" });
    expect(laysAudio(r)).toBe(true);
    expect(cutPlan(r, booked()).map((s) => s.name)).toEqual([LAY_STEP, LAND_STEP]);
    expect(cutPlan(r, booked(LAY_STEP)).map((s) => s.name)).toEqual([LAND_STEP]);
  });

  it("a placed effect alone lays; a request recorded before effects parses with no sfx key; mix keys are held to their bounds", () => {
    const fx = { clipId: "sfx:1", takeId: "st_1", name: "door slam", audio, startS: 1 };
    expect(cutPlan(request({ sfx: [fx] }), booked()).map((s) => s.name)).toEqual([ASSEMBLE_STEP, LAY_STEP, LAND_STEP]);
    expect("sfx" in request()).toBe(false);
    expect(request({ lines: [{ roleId: "r1", name: "Lead", line: "hello", audio, gainDb: -3, pan: 0.5, offsetMs: 120, mute: false, preset: "radio" }], bus: { bedDb: -18 } }).lines[0]?.preset).toBe("radio");
    const bad = (over: Record<string, unknown>) => parseCutRequest({ productionId: "prdn:x", cutId: "cut-1", format: "trailer", aspect: "16:9", takes: [{ takeId: "take-1", video: blob, durationS: 5 }], lines: [], silence: false, estimates: { assemble: est, lay: est }, by: "op", ...over }).ok;
    expect(bad({ sfx: [{ ...fx, gainDb: 40 }] })).toBe(false);
    expect(bad({ lines: [{ roleId: "r1", name: "Lead", line: "hello", audio, preset: "loud" }] })).toBe(false);
    expect(bad({ bus: { bedDb: 3 } })).toBe(false);
  });

  it("refuses a request with no take", () => {
    expect(parseCutRequest({ productionId: "prdn:x", cutId: "cut-1", format: "trailer", aspect: "16:9", takes: [], lines: [], silence: false, estimates: { assemble: est, lay: est }, by: "op" }).ok).toBe(false);
  });
});
