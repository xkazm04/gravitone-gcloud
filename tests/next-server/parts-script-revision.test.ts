import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ok, type Result } from "@gt/domain/errors";
import type { PartOp, PartView, ScriptData } from "@gt/domain/partView";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { readPart, writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";

import { BASELINE, type Version } from "../../lib/script/versions.ts";
import type { Beat } from "../../lib/script/types.ts";
import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import { loadPart, opPart, resetParts } from "../../app/(studio)/projects/[id]/_part/fixture.ts";
import { actReceipt, confirmAct } from "../../app/(studio)/projects/[id]/_part/fixtureActs.ts";
import { write, type Rec } from "../../app/(studio)/projects/[id]/_part/fixtureLog.ts";
import type { ScriptRec } from "../../app/(studio)/projects/[id]/_part/fixtureScript.ts";
import { TARIFF_RENDERS, tariffSource } from "../../app/(studio)/projects/[id]/_part/fixtureWorld/tariff.ts";
import { resetProduce } from "../../app/(studio)/projects/_port/fixture.ts";

// SEE A SCRIPT REVISION BEFORE ACCEPTING IT; WAIVE GATE FINDINGS BY NAME (tiger C3a; registry
// quality-gates waiver-names-its-finding). A staged model version that rewrites one beat, retimes
// another, cuts a third and re-attributes a fourth is drawn beat by beat before accept, and reading
// it writes nothing. Accepting over the gate names each blocking finding: fewer than all is
// refused, a waiver naming no blocking finding is refused, all of them are frozen on the version's
// GateOverride and the version reads "override · N". A simulated version shows weights only.

const NOW = Date.parse("2026-11-09T09:00:00Z");
const OP = { kind: "operator", id: "op" } as const;
const RENDER = TARIFF_RENDERS[0]!;
const RID = RENDER.id;

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
type Doc = Extract<ScriptData, { face: "document" }>;
const doc = (v: PartView): Doc => {
  if (v.kind !== "script" || v.data.face !== "document") throw new Error("not the beat document");
  return v.data;
};

/** The planted revision: 0:14 rewritten (with two figures no fact holds), 0:40 retimed to 0:44,
 *  0:58 cut, 0:26 re-attributed, and the beat after the cut joined by AND THEN. */
function planted(): Version {
  const b = RENDER.beats;
  const beats: Beat[] = b
    .filter((x) => x.at !== "0:58")
    .map((x) => (x.at === "0:14" ? { ...x, text: "An exemption ended in 2031: under eight hundred dollars, 4417 parcels a day skipped the duty." } : x.at === "0:40" ? { ...x, at: "0:44" } : x.at === "1:12" ? { ...x, connector: "AND THEN" } : x));
  return {
    ...BASELINE,
    id: "v2",
    label: "Version 2",
    basedOn: "baseline",
    createdAt: NOW,
    engine: "model",
    beats: { [RID]: beats },
    attribution: { [RID]: { "0:26": ["f-volume"] } },
    modelRefusals: [{ note: "descope f-share", why: "no beat speaks it" }],
    chainBreaks: [{ renderId: RID, at: "1:12", connector: "AND THEN", why: "the beat it argued from was cut" }],
  };
}

function checkCompare(d: Doc): void {
  const cmp = d.staged?.compare;
  if (cmp === undefined || cmp === null || cmp.engine !== "model") throw new Error("no model comparison");
  const row = (at: string) => cmp.rows.find((r) => r.before?.at === at || r.after?.at === at);
  expect(row("0:14")?.change).toBe("rewritten");
  expect(row("0:44")).toMatchObject({ change: "retimed", before: { at: "0:40" }, after: { at: "0:44" } });
  expect(row("0:58")?.change).toBe("cut");
  expect(row("0:26")).toMatchObject({ change: "kept", cardsAfter: ["f-volume"] });
  expect(row("0:26")?.cardsBefore).not.toEqual(["f-volume"]);
  expect(cmp.rows.filter((r) => r.change === "kept").length).toBe(RENDER.beats.length - 3);
  expect(cmp.chainBreaks).toEqual([{ at: "1:12", why: "the beat it argued from was cut" }]);
  expect(cmp.modelRefusals).toEqual([{ note: "descope f-share", why: "no beat speaks it" }]);
  // No engine account on the version: the cost is unknown, never zero.
  expect(cmp.receipt).toBe("the engine returned a plan but reported nothing about the run");
}

const waiversOf = (d: Doc) => (d.staged?.findings ?? []).map((f) => ({ rule: f.rule, subject: f.subject, renderId: f.renderId, ...(f.at === undefined ? {} : { at: f.at }) }));

/* ── the fixture side ─────────────────────────────────────────────────────── */

describe("fixture: a staged revision on the quiet tariff", () => {
  const P = "the-quiet-tariff";
  beforeEach(() => {
    resetProduce(NOW);
    resetParts();
  });
  const load = () => must(loadPart(P, "script", NOW));
  const op = (o: PartOp) => opPart(P, "script", load().rev, o, NOW);
  const stage = () => {
    load();
    const rec = globalThis.__gtPartFixture?.script.get(P) as Rec<ScriptRec> | undefined;
    if (rec === undefined) throw new Error("no script record");
    write(rec, { ...rec.data, staged: planted() }, { label: "recalibrate", by: "job:test", kind: "job", at: NOW });
  };

  it("draws every change before accept, and reading it moves no rev", () => {
    stage();
    const v1 = load();
    checkCompare(doc(v1));
    expect(load().rev).toBe(v1.rev);
  });

  it("refuses an accept over the gate that waives less than every blocking finding, and stores all of them", () => {
    stage();
    const d = doc(load());
    const all = waiversOf(d);
    expect(d.staged?.gate.blocked).toBe(true);
    expect(all.map((w) => `${w.rule}|${w.subject}`)).toEqual(expect.arrayContaining(["traceability|2031", "traceability|4417"]));
    const short = op({ op: "accept-over-gate", versionId: "v2", waived: all.slice(1) });
    expect(short.ok ? "applied" : short.error.message).toMatch(/^1 blocking finding not waived: /);
    const stray = op({ op: "accept-over-gate", versionId: "v2", waived: [...all, { rule: "traceability", subject: "9999" }] });
    expect(stray.ok ? "applied" : stray.error.message).toBe("a waiver names no blocking finding: traceability · 9999");
    const done = must(op({ op: "accept-over-gate", versionId: "v2", waived: all }));
    if (done.kind !== "applied") throw new Error("conflict");
    expect(doc(done.view).versions.at(-1)?.waived).toBe(all.length);
    const rec = globalThis.__gtPartFixture?.script.get(P) as Rec<ScriptRec> | undefined;
    expect(rec?.data.accepted.at(-1)?.override?.waived?.map((w) => `${w.rule}|${w.subject}`)).toEqual(all.map((w) => `${w.rule}|${w.subject}`));
  });

  it("a simulated recalibration shows weights only, never prose", () => {
    must(op({ op: "note-add", cardId: "f-volume", kind: "more-focus" }));
    const r = must(actReceipt(P, "script", "recalibrate", NOW));
    must(confirmAct(P, "script", "recalibrate", r.token, NOW));
    const cmp = doc(load()).staged?.compare;
    expect(cmp?.engine).toBe("simulated");
    expect(cmp !== null && cmp !== undefined && "rows" in cmp).toBe(false);
  });
});

/* ── the real side ────────────────────────────────────────────────────────── */

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
let kernels: Kernel[] = [];
afterEach(() => {
  for (const k of kernels) k.close();
  kernels = [];
});

function real(): { store: Store; port: ReturnType<typeof makeRealPart> } {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-revision-"));
  dirs.push(dir);
  const k = must(openKernel(path.join(dir, "k.sqlite")));
  kernels.push(k);
  const store = k.store;
  must(compose(store, { recipe: "film/short-educational-video" }, OP, { id: "p1" }));
  const src = tariffSource();
  const land = (partId: string, next: Record<string, unknown>) => must(writePart(store, { projectId: "p1", partId, baseRev: "current", act: "land", op: {}, label: "land", by: { kind: "machine", id: "job:test" }, next: () => ok(next) }));
  land("p1/research", { "research-notebook": { topic: "t", notebook: src.notebook, engine: null, followUps: [], revisions: [], source: { kind: src.kind, conclusions: src.conclusions, dimensions: src.dimensions, tags: src.tags, digest: src.digest } }, "research-scope": { scope: {}, confirmed: {}, digest: src.digest } });
  land("p1/script", { "script-versions": { notes: [], accepted: [], candidates: [RENDER], staged: planted(), engine: null }, "script-adopted": { renderId: RID } });
  return { store, port: makeRealPart({ store: () => ok(store), now: () => NOW, gates: { store: () => ok(store), blobs: () => blobStore(path.join(dir, "blobs")), now: () => NOW } }) };
}

describe("real: the same revision over the kernel", () => {
  it("draws the same comparison, moves no rev, refuses a short waiver list and stores the full one", async () => {
    const { store, port } = real();
    const v1 = must(await port.loadPart({ projectId: "p1", key: "script" }));
    checkCompare(doc(v1));
    expect(must(await port.loadPart({ projectId: "p1", key: "script" })).rev).toBe(v1.rev);
    const all = waiversOf(doc(v1));
    const short = await port.opPart({ projectId: "p1", key: "script", baseRev: v1.rev, op: { op: "accept-over-gate", versionId: "v2", waived: all.slice(1) } });
    expect(short.ok ? "applied" : short.error.message).toMatch(/^1 blocking finding not waived: /);
    const done = must(await port.opPart({ projectId: "p1", key: "script", baseRev: v1.rev, op: { op: "accept-over-gate", versionId: "v2", waived: all } }));
    if (done.kind !== "applied") throw new Error("conflict");
    expect(doc(done.view).versions.at(-1)?.waived).toBe(all.length);
    const snap = must(readPart(store, { projectId: "p1", partId: "p1/script" }));
    const accepted = (snap.records.get("script-versions")?.["accepted"] ?? []) as Version[];
    expect(accepted.at(-1)?.override?.waived?.length).toBe(all.length);
  });
});
