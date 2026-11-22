// LANE - A LESSON'S MEAN SAYS HOW MANY TAKES IT WAS MEASURED ON (static, pure).
//
// lib/sound/insights.ts averages over only the takes that carried a score, and it used to drop
// that count: "kept 7 of 9 (mean 7.4)" could be a mean over ONE scored take. The cell now carries
// `scored`, a mean is a measurement only once `scored` clears the evidence floor (MIN_N), a
// lesson's evidence carries the count, and a lesson persisted before the count existed reads as
// `scored: null` - unknown, never zero (measurement-honesty minimum-sample-floors).
import { test, expect } from "@playwright/test";

import { cellView, claimDraft, meanView, MIN_N, sortRows, type StrengthCell } from "@gt/ui/components/audio/strengths.ts";

import { computeInsights } from "@/lib/sound/insights";
import { parseLessonInput, type LedgerVerdict } from "@/lib/sound/ledger";

const lofi = { genre: ["lo-fi"], mood: [], instrument: [], sfxCategory: null };
function row(i: number, score: number | null): LedgerVerdict {
  return {
    takeId: `st-${i}`, kind: "music", provider: "suno", op: "compose", origin: "agent", technique: [], terms: lofi,
    prompt: "p", negative: null, durationS: 30, verdict: i < 3 ? "kept" : "rejected", ratings: {}, score,
    reasons: i < 3 ? [] : ["off-brief"], huntId: null, judgedAt: "2026-10-05T10:00:00.000Z",
  };
}

test("insights: one scored take of five is a cell with scored=1 and no measured mean", () => {
  const { cells } = computeInsights([row(0, 9), row(1, null), row(2, null), row(3, null), row(4, null)]);
  const cell = cells.find((c) => c.facet === "genre")!;
  expect(cell).toMatchObject({ n: 5, kept: 3, meanScore: 9, scored: 1 });

  const v = cellView(cell as StrengthCell);
  expect(v).toMatchObject({ state: "measured", n: 5, mean: null, meanView: { state: "thin", scored: 1 } });
  expect(claimDraft(cell as StrengthCell)).not.toContain("mean");
  // A mean that is not measured does not rank.
  const rows = sortRows([{ value: "a", cells: { suno: cell as StrengthCell }, n: 5 }], { key: "mean", provider: "suno", dir: "desc" });
  expect(rows).toHaveLength(1);
});

test("insights: at the floor the mean is measured and the claim cites the scored count", () => {
  const { cells } = computeInsights([row(0, 8), row(1, 7), row(2, 6), row(3, null)]);
  const cell = cells.find((c) => c.facet === "genre")!;
  expect(cell).toMatchObject({ n: 4, scored: MIN_N, meanScore: 7 });
  expect(cellView(cell as StrengthCell)).toMatchObject({ mean: "7.0", meanView: { state: "measured", scored: 3 } });
  expect(claimDraft(cell as StrengthCell)).toContain("(mean 7.0 over 3 scored)");
});

test("a mean states its sample: thin -> a named ghost, never the figure; unknown -> flagged; none -> nothing", () => {
  expect(meanView(null, 5)).toEqual({ state: "none" });
  expect(meanView(7.44, 2)).toEqual({ state: "thin", scored: 2 });
  expect(meanView(7.44, null)).toEqual({ state: "unknown", mean: "7.4" });
  expect(meanView(7.44, undefined)).toEqual({ state: "unknown", mean: "7.4" });
  expect(meanView(7.44, 3)).toEqual({ state: "measured", mean: "7.4", scored: 3 });
});

test("a lesson persisted before the count parses: scored is null, not 0", () => {
  const old = parseLessonInput({ kind: "music", claim: "when x, brief y, because z", evidence: { n: 3, keepRate: 0.5, meanScore: 7, takeIds: ["a"] } });
  expect(old.evidence.scored).toBeNull();
  const now = parseLessonInput({ kind: "music", claim: "when x, brief y, because z", evidence: { n: 3, keepRate: 0.5, meanScore: 7, scored: 2, takeIds: ["a"] } });
  expect(now.evidence.scored).toBe(2);
  expect(parseLessonInput({ kind: "music", claim: "c", evidence: { n: 1, scored: -1 } }).evidence.scored).toBeNull();
});
