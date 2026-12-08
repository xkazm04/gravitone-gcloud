// LANE — DOES THE GRADER PREDICT THE HUMAN? (dynamic, foundry-forge-A)
//
// The forge draws two automatic scores under every cull tile, and the cull is
// where the human decides. pipeline/foundry/README.md calls grading "a
// pre-filter, never a verdict" and says the ledger is "how we learn whether the
// grader predicts the human" -- but nothing ever measured it across runs. The
// moonshot card measured it by hand on 2026-10-05 against the 87 rows of
// pipeline/foundry/ledger.json: craft ranks kept against rejected BACKWARDS
// (AUC 0.29), style is near chance (0.58), and the text veto has never fired.
// The meters were steering the curator the wrong way and nothing could say so.
//
// lib/foundry/calibration.ts is that measurement as a pure function, and this
// file holds it to the card's acceptance cases:
//
//   1. over the REAL tracked ledger: craft inverted, style chance, has_text
//      insufficient -- read from disk, never copied into a fixture, so a ledger
//      that changes moves this probe and not a stale constant;
//   2. below the minimum-sample floor a field is `insufficient` and carries no
//      AUC at all -- never a number that looks like a measurement;
//   4. a row graded by another grader version is excluded from the series and
//      counted in `other_graders`;
//   5. the cull-order function ignores a field the calibration says is inverted.
//   7. (sweep 2026-10-24) the AUC is the pair walk's to the bit, ties half, and a
//      2,000-row ledger calibrates in well under the 16 s the pair walk took --
//      the forge commit runs this inside the catalogue lock.
//
// Cases 3 (commitRun writes grader-calibration.json) and 6 (thumbnails kept
// before unlink) live in lib/foundry/store.ts's commit and wait for the
// foundry-engine-A write lock; they are not asserted here.
//
// The cull's meters (an inverted or chance field drawn as a <Ghost>) retired with v1's /foundry
// in Phase 6 wave C; see the note where that case stood.

import { readFileSync } from "node:fs";
import path from "node:path";

import { test, expect } from "@playwright/test";

import {
  CALIBRATION_METHOD,
  calibrate,
  calibrationFile,
  cullOrder,
  fieldStatus,
  graderStamp,
  seriesKey,
  type CalibrationRow,
} from "@/lib/foundry/calibration";
import type { Candidate, LedgerRow } from "@/lib/foundry/types";

const LEDGER = path.join(process.cwd(), "pipeline", "foundry", "ledger.json");
const realRows = (): LedgerRow[] => (JSON.parse(readFileSync(LEDGER, "utf8")) as { rows: LedgerRow[] }).rows;

/** n keeps and m rejects, with a field that separates them perfectly (or not). */
function rows(nKeep: number, nReject: number, opts: { craftKeep?: (i: number) => number; craftReject?: (i: number) => number; mechanism?: string; digest?: string | null } = {}): CalibrationRow[] {
  const out: CalibrationRow[] = [];
  for (let i = 0; i < nKeep; i++)
    out.push({ mechanism: opts.mechanism ?? "text", verdict: "keep", craft: opts.craftKeep?.(i) ?? 0.8 + i * 0.001, style_score: 0.5, has_text: false, by: "human", grader: "g", grader_digest: opts.digest ?? null });
  for (let i = 0; i < nReject; i++)
    out.push({ mechanism: opts.mechanism ?? "text", verdict: "reject", craft: opts.craftReject?.(i) ?? 0.2 + i * 0.001, style_score: 0.5, has_text: false, by: "human", grader: "g", grader_digest: opts.digest ?? null });
  return out;
}

/* ── 1. the real ledger ───────────────────────────────────────────────────── */

test("calibration over the tracked ledger: craft inverted, style chance, has_text insufficient", () => {
  const all = realRows();
  // The walk read something: a ledger that came back empty would make every
  // field `insufficient` and the has_text assertion would pass vacuously.
  expect(all.length).toBeGreaterThanOrEqual(87);
  const cal = calibrate(all);
  expect(cal.n).toBe(all.length);

  const craft = cal.fields.craft.all;
  expect(craft.n_keep + craft.n_reject).toBe(all.length);
  expect(craft.auc).not.toBeNull();
  expect(craft.auc!).toBeCloseTo(0.29, 1);
  expect(craft.status).toBe("inverted");
  expect(craft.ci![1]).toBeLessThan(0.5);

  expect(cal.fields.style_score.all.status).toBe("chance");
  expect(cal.fields.style_score.all.auc!).toBeCloseTo(0.58, 1);

  expect(cal.fields.has_text.all.status).toBe("insufficient");
  expect(cal.fields.has_text.all.auc).toBeNull();

  // THE MECHANISM SPLIT IS MANDATORY: the card's own risk note says the
  // inversion may be a ref-early artifact. Both lanes are reported on their own.
  expect(Object.keys(cal.fields.craft.by_mechanism).sort()).toEqual(["ref-early", "text"]);
});

test("calibration is deterministic: a fixed seed, the same CI every time", () => {
  const a = calibrate(realRows());
  const b = calibrate(realRows());
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  expect(CALIBRATION_METHOD.seed).toBeGreaterThan(0);
});

/* ── 7. rank, not pairs ───────────────────────────────────────────────────── */

/** n rows on a coarse grid (ties on purpose), seeded so every run sees the same ledger. */
function gridRows(n: number, grain: number, seed = 7): CalibrationRow[] {
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: n }, (_, i) => ({ mechanism: i % 2 ? "text" : "ref-early", verdict: r() < 0.3 ? ("keep" as const) : ("reject" as const), craft: Math.round(r() * grain) / grain, style_score: Math.round(r() * grain) / grain, has_text: r() < 0.1, by: "human" as const, grader: "g", grader_digest: null }));
}

test("the AUC equals the pair walk's, ties half, to the bit", () => {
  const rs = gridRows(300, 10);
  const keep = rs.filter((r) => r.verdict === "keep").map((r) => r.craft as number);
  const reject = rs.filter((r) => r.verdict === "reject").map((r) => r.craft as number);
  let s = 0;
  for (const k of keep) for (const j of reject) s += k > j ? 1 : k === j ? 0.5 : 0;
  const walked = Math.round((s / (keep.length * reject.length)) * 1000) / 1000;
  expect(calibrate(rs).fields.craft.all.auc).toBe(walked);
});

test("a 2,000-row ledger calibrates in seconds, not the pair walk's sixteen", () => {
  const rs = gridRows(2000, 100);
  const t = performance.now();
  const file = calibrationFile(rs);
  const ms = performance.now() - t;
  console.log(`[calibration] 2000 rows: ${Math.round(ms)} ms`);
  expect(file.ledger_rows).toBe(2000);
  expect(ms).toBeLessThan(4000);
});

/* ── 2. the floor ─────────────────────────────────────────────────────────── */

test("below the floor a field is insufficient and carries no number", () => {
  const floor = CALIBRATION_METHOD.floor;
  // A perfect separator -- it would read calibrated if the floor were not there.
  const thin = calibrate(rows(floor - 1, 40));
  expect(thin.fields.craft.all.status).toBe("insufficient");
  expect(thin.fields.craft.all.auc).toBeNull();
  expect(thin.fields.craft.all.ci).toBeNull();
  expect(thin.fields.craft.all.short).toBe("floor");

  // At the floor the same separator is a calibrated field, and its reverse inverted.
  expect(calibrate(rows(floor + 4, floor + 4)).fields.craft.all.status).toBe("calibrated");
  expect(
    calibrate(rows(floor + 4, floor + 4, { craftKeep: (i) => 0.1 + i * 0.001, craftReject: (i) => 0.9 - i * 0.001 })).fields.craft.all.status,
  ).toBe("inverted");

  // A field that never varies is not evidence either way.
  const constant = calibrate(rows(20, 20));
  expect(constant.fields.has_text.all.status).toBe("insufficient");
  expect(constant.fields.has_text.all.short).toBe("constant");
});

/* ── 4. the grader digest ─────────────────────────────────────────────────── */

test("a row graded by another grader version is excluded and counted in other_graders", () => {
  const current = rows(12, 12, { digest: "aaaa1111bbbb2222" });
  const older = rows(3, 5, { digest: "0000ffff0000ffff" });
  const unstamped = rows(2, 2, { digest: null });
  const series = seriesKey(current[0]);
  expect(series).toBe("g@aaaa1111bbbb2222");
  expect(seriesKey(unstamped[0])).toBe("unstamped");

  const cal = calibrate([...current, ...older, ...unstamped], { series });
  expect(cal.series).toBe(series);
  expect(cal.n).toBe(24);
  expect(cal.fields.craft.all.n_keep + cal.fields.craft.all.n_reject).toBe(24);
  expect(cal.other_graders).toEqual({ "g@0000ffff0000ffff": 8, unstamped: 4 });

  // The file names every series the ledger holds, each measured on its own rows.
  const file = calibrationFile([...current, ...older, ...unstamped]);
  expect(Object.keys(file.series).sort()).toEqual(["g@0000ffff0000ffff", "g@aaaa1111bbbb2222", "unstamped"]);
  expect(file.series["g@aaaa1111bbbb2222"].n).toBe(24);
});

test("calibration never hears an auto-reject or a model's verdict, and counts the rows it left out", () => {
  const human = rows(12, 12, { digest: "aaaa1111bbbb2222" });
  const auto = rows(0, 30, { digest: "aaaa1111bbbb2222" }).map((r) => ({ ...r, by: undefined, auto: true as const }));
  const model = rows(5, 0, { digest: "aaaa1111bbbb2222" }).map((r) => ({ ...r, by: "model" as const }));
  const legacy = rows(4, 6, { digest: "aaaa1111bbbb2222" }).map((r) => ({ ...r, by: undefined }));
  const withNoise = calibrationFile([...human, ...auto, ...model, ...legacy]);
  const clean = calibrationFile([...human, ...legacy]);
  expect(withNoise.human_rows).toBe(34);
  expect(withNoise.excluded).toEqual({ auto: 30, model: 5, legacy: 10 });
  expect(withNoise.ledger_rows).toBe(69);
  expect(withNoise.series, "the auto-rejects and the model's keeps move no AUC").toEqual(clean.series);
  // Legacy rows (no `by`, from before attribution) are measured and counted: dropping them emptied
  // every tracked series (87 of 87 rows, 2026-12-08). The count says how much of a series predates it.
  const old = calibrationFile(legacy);
  expect(old.human_rows).toBe(10);
  expect(old.excluded?.legacy).toBe(10);
});

test("the tracked grader-calibration.json is the calibration of the tracked ledger", () => {
  const tracked = JSON.parse(readFileSync(path.join(process.cwd(), "pipeline", "foundry", "grader-calibration.json"), "utf8"));
  const fresh = calibrationFile(realRows());
  expect(tracked.method).toEqual(fresh.method);
  expect(Object.keys(tracked.series)).toEqual(Object.keys(fresh.series));
  expect(tracked.excluded).toEqual(fresh.excluded);
});

/* ── 5. the cull order ────────────────────────────────────────────────────── */

function cand(id: string, craft: number, style: number): Candidate {
  return {
    id,
    scene: "s",
    style: "st",
    mechanism: "text",
    seed: 1,
    file: `${id}.png`,
    sidecar: `${id}.json`,
    status: "graded",
    error: null,
    grade: {
      grader: "g",
      at: "",
      craft: { score: craft, per_field: {}, annotation: {} },
      style: { score: style, per_field: {}, readback: { has_text: false, render_mode: "", palette_strategy: "", edge_treatment: "", black_handling: "", dominant_colours: [], depiction: "" } },
      veto: { has_text: false },
      unmeasured: [],
    },
  };
}

test("the cull order ignores an inverted field", () => {
  // craft inverted (rejects score higher), style calibrated.
  const ledger: CalibrationRow[] = [
    ...rows(12, 12, { craftKeep: (i) => 0.1 + i * 0.001, craftReject: (i) => 0.9 - i * 0.001 }).map((r) => ({
      ...r,
      style_score: r.verdict === "keep" ? 0.9 : 0.1,
    })),
  ];
  const cal = calibrate(ledger);
  expect(fieldStatus(cal, "craft", "text")).toBe("inverted");
  expect(fieldStatus(cal, "style_score", "text")).toBe("calibrated");

  // high craft / low style first in input order; an order that read craft
  // would keep it first.
  const cs = [cand("a", 0.95, 0.2), cand("b", 0.1, 0.9), cand("c", 0.5, 0.5)];
  expect(cullOrder(cs, cal)).toEqual(["b", "c", "a"]);

  // Nothing calibrated: the order is the run's own, untouched.
  expect(cullOrder(cs, calibrate(realRows()))).toEqual(["a", "b", "c"]);
  expect(cullOrder(cs, null)).toEqual(["a", "b", "c"]);
});

test("the real ledger: no field steers the cull today", () => {
  const cal = calibrate(realRows());
  for (const m of ["text", "ref-early"]) {
    for (const f of ["craft", "style_score", "has_text"] as const) expect(fieldStatus(cal, f, m)).not.toBe("calibrated");
  }
});

/* ── the meters (retired) ─────────────────────────────────────────────────── */

// The Ghost-meter case retired with v1's /foundry (Phase 6 wave C): app/foundry/ui.tsx's ScoreMeters
// and ScorePill drew the grades under every cull tile, and an inverted or chance field had to be
// drawn as a Ghost so it could not steer the curator. The Board draws no grade meter at all - a
// grade reaches it only as a calibration chip, and the cull order reads kernel calibration
// (packages/kernel/test/calibration.test.ts holds `cullOrder` to calibrated grades only) - so the
// failure the meters case guarded has no surface left to happen on.

/* ── 6. the commit stamps the row ─────────────────────────────────────────── */

test("a stamped grade stamps its ledger row; an unstamped one adds no keys", () => {
  expect(graderStamp({ grader: "m", grader_digest: "abc" })).toEqual({ grader: "m", grader_digest: "abc" });
  expect(graderStamp({ grader: "m" })).toEqual({});
  expect(graderStamp(null)).toEqual({});
});
