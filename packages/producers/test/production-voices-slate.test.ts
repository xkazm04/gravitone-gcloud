import { describe, expect, it } from "vitest";

import { composeSlate, type LibraryVoice, type SlateInput, type VoiceSlate } from "@gt/domain/voiceSlate";

import { heldFrom, slateBill, slatePlan, type SlateWork } from "../src/production-voices/slate.ts";

// A SLATE'S RECORDING AS STEPS, pure (spark game-engine WP-V): the order, what a resume still buys, what one candidate's
// failure drops, and what the next slate is handed. The bound job is tests/next-server/voice-slate.test.ts.

const ids = ["VoiceCormac0001", "VoiceGideon0002", "VoiceMarta00003", "VoiceOdile00004"];
const library = new Map(ids.map((voiceId, i) => [voiceId, { voiceId, name: `Voice ${i}` } satisfies LibraryVoice] as const));
const lines = [{ register: "plain", text: "Every evening at six the lamps came up along the canal, one by one, and nobody asked who lit them." }, { register: "dry", text: "[dryly] He was punctual." }, { register: "low", text: "Go." }];
const compose = (over: Partial<SlateInput>, candidates: readonly Record<string, unknown>[], withLines = true): VoiceSlate => {
  const r = composeSlate({ ask: { brief: "b", candidates, ...(withLines ? { lines } : {}) }, n: 1, by: "a", at: "2026-12-08T10:00:00.000Z", library, ...over });
  if (!r.ok) throw r.error;
  return r.value;
};
const lib = (i: number) => ({ voiceId: ids[i], axis: `axis ${i}`, why: "w" });
const designed = { description: "an old voice, slow and dry, with a little gravel under it", axis: "weight", why: "w" };
const slate = compose({}, [lib(0), lib(1), lib(2), designed]);
const work: SlateWork = { slate, held: {} };
const outs = (o: Record<string, Record<string, unknown>>) => new Map(Object.entries(o).map(([step, value]) => [step, { step, value, at: "t" }]));
const names = (w: SlateWork, o = outs({})) => slatePlan(w, o, "credits").map((s) => s.name);
const CHARS = [...lines].reduce((n, l) => n + l.text.length, 0);

describe("a slate's plan", () => {
  it("finishes one candidate before the next: its lines or its design, then its level", () => {
    expect(names(work)).toEqual(["r1-v1", "r1-v2", "r1-v3"].flatMap((c) => [`read:${c}:0`, `read:${c}:1`, `read:${c}:2`, `level:${c}`]).concat(["design:r1-v4", "level:r1-v4"]));
  });

  it("a resume plans only what is not booked", () => {
    const o = outs({ "read:r1-v1:0": {}, "read:r1-v1:1": {}, "read:r1-v1:2": {}, "level:r1-v1": {}, "read:r1-v2:0": {} });
    expect(names(work, o).slice(0, 3)).toEqual(["read:r1-v2:1", "read:r1-v2:2", "level:r1-v2"]);
  });

  it("a failed candidate drops its own steps and nobody else's", () => {
    const o = outs({ "read:r1-v1:0": { failed: "voice not found" } });
    expect(names(work, o)).toEqual(names(work).filter((s) => !s.includes("r1-v1")));
  });

  it("bills the characters sent, three readings for a design, nothing for what is held", () => {
    const b = slateBill(work);
    expect(b.candidates.map((c) => c.characters).slice(0, 3)).toEqual([CHARS, CHARS, CHARS]);
    expect(b.characters).toBe(b.candidates.reduce((n, c) => n + c.characters, 0));
    expect(slateBill({ slate, held: { "level:r1-v1": {}, "read:r1-v2:0": {} } }).candidates.map((c) => c.characters).slice(0, 2)).toEqual([0, CHARS - (lines[0]?.text.length ?? 0)]);
  });
});

describe("what a later recording is handed", () => {
  const done = outs({
    "read:r1-v1:0": { a: 1 }, "read:r1-v1:1": { a: 2 }, "read:r1-v1:2": { a: 3 }, "level:r1-v1": { clips: [] },
    "read:r1-v2:0": { failed: "x" },
    "design:r1-v4": { previews: [{ p: 1 }, { p: 2 }, { p: 3 }] }, "level:r1-v4": { clips: [{ p: 1 }, { p: 2 }, { p: 3 }] },
  });

  it("the same slate again: everything bought, and never a failure", () => {
    const held = heldFrom(slate, work, done);
    expect(Object.keys(held).sort()).toEqual(["design:r1-v4", "level:r1-v1", "level:r1-v4", "read:r1-v1:0", "read:r1-v1:1", "read:r1-v1:2"]);
  });

  it("the next slate: its anchors' clips under its own step names, and only the kept preview", () => {
    const next = compose({ n: 2, prior: { slate, marks: [{ voiceId: "r1-v1", verdict: "keep" }, { voiceId: "r1-v4-p2", verdict: "keep" }] } }, [lib(1), lib(3)], false);
    const held = heldFrom(next, work, done);
    expect(Object.keys(held).sort()).toEqual(["design:r2-v2", "level:r2-v1", "level:r2-v2", "read:r2-v1:0", "read:r2-v1:1", "read:r2-v1:2"]);
    expect(held["level:r2-v2"]).toEqual({ clips: [{ p: 2 }] });
    expect(names({ slate: next, held }).every((s) => s.includes("r2-v3") || s.includes("r2-v4"))).toBe(true);
  });
});
