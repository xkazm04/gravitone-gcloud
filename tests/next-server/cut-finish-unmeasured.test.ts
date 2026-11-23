import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { FIXTURE_PROJECT_ID, deriveTimeline, turnOf, turnsOf, type CutScene } from "../../lib/cut/deriveTimeline.ts";
import { explainerCut } from "../../lib/cut/explainer.ts";
import { finishLine } from "../../lib/cut/finishLine.ts";
import { nudgeOffsets } from "../../lib/cut/offsets.ts";


// DIRECTION 11. A cut with no drift instrument has not passed its drift row, it has not been asked;
// that unmeasured row holds nothing (the finish rule counts fails only); and a "Returns" section
// is not the act-two turn.

const { finishRule } = await import("../../lib/parts/verdict.ts");
const SHA = "9f2c6a1e0b7d4c3f8a5e2d1c0b9a8f7e6d5c4b3a29180f7e6d5c4b3a2918a0b1";
const unit = (id: string, startS: number, line = "") => ({
  id, sourceId: "cut-1", beatRef: { at: `0:${String(startS).padStart(2, "0")}` }, ordinal: 1, ofBeat: 1, startS, holdS: 15, kind: "beat", beatKind: "hook", title: id, line, plate: { state: "ready", src: `sha256:${SHA}` }, clip: { status: "not-started", motion: "" }, elements: [], texts: [],
});
const real = () => deriveTimeline({ projectId: "p1", project: { title: "T", logline: "", targetS: 30 }, units: [unit("u1", 0, "a line"), unit("u2", 15)] as never, spots: null, takes: {}, storeTakeIds: null });
const row = (cut: ReturnType<typeof real>, o = {}) => finishLine(cut, o).find((r) => r.id === "drift")!;
const OPTS = { plansVoice: false, explainer: false, holdsFirst: true, emptyAnyFace: true };

describe("the drift row", () => {
  it("reads unmeasured on a real cut, however far a clip is nudged", () => {
    const cut = real();
    expect(row(cut).verdict).toBe("unmeasured");
    const clip = cut.clips[0]!;
    expect(row(cut, nudgeOffsets({}, clip, 4000)).verdict).toBe("unmeasured");
  });

  it("reads unmeasured on an explainer's cut", () => {
    const cards = [{ id: "k1", section: "s1", title: "One", caption: "a line", state: "drawn" }];
    expect(row(explainerCut({ cards: cards as never, voice: { text: {}, takes: {}, byLine: {} }, targetS: 30 })).verdict).toBe("unmeasured");
  });

  it("keeps the fixture's measured drift", () => {
    const fx = deriveTimeline({ projectId: FIXTURE_PROJECT_ID, project: { title: "T", logline: "", targetS: 31 }, frames: null, spots: null });
    expect([row(fx).verdict, row(fx).value]).toEqual(["fail", "1"]);
    const drifting = fx.clips.find((c) => c.status === "drift")!;
    expect(row(fx, nudgeOffsets({}, drifting, -(drifting.offsetMs ?? 0))).verdict).toBe("pass");
  });

  it("does not move a real cut's verdict: the same state and the same holds, drift pass or unmeasured", () => {
    const cut = real();
    const withDrift = { ...cut, clips: cut.clips.map((c) => ({ ...c, offsetMs: 0 })) };
    expect(row(withDrift).verdict).toBe("pass");
    const a = finishRule(cut, {}, OPTS);
    const b = finishRule(withDrift, {}, OPTS);
    expect(a.state).toBe(b.state);
    expect(a.codes.map((c) => c.code).filter((k) => k !== "finish-line")).toEqual(b.codes.map((c) => c.code).filter((k) => k !== "finish-line"));
  });
});

describe("the turn", () => {
  const sc = (id: string, mood: string, startS: number): CutScene => ({ id, index: 1, label: `label ${id}`, mood, startS, durS: 5 });

  it("matches the word, not a substring: a section 'Returns' places no mark", () => {
    expect(turnOf([sc("a", "Returns", 0), sc("b", "returned", 5), sc("c", "return on spend", 10)])).toBeNull();
    expect(turnOf([sc("a", "hook", 0), sc("b", "Turn", 5)])).toEqual({ atS: 5, label: "label b" });
  });

  it("two turn scenes are both named, in clock order", () => {
    expect(turnsOf([sc("a", "turn", 0), sc("b", "hook", 5), sc("c", "the turn", 10)])).toEqual([
      { atS: 0, label: "label a" },
      { atS: 10, label: "label c" },
    ]);
  });
});
