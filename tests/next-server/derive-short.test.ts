import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env["GRAVITONE_PRODUCE_SIDE"] = "fixture";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
});
vi.mock("server-only", () => ({}));

import { err, ok, type Result } from "@gt/domain/errors";
import type { DeriveFrom } from "@gt/domain/produce";
import { CONTRACT_RULES, type Finding, type PartView } from "@gt/domain/partView";
import { composeInputSchema } from "@gt/domain/produce.schema";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { compose as kernelCompose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";

import { fixtureSource } from "../../lib/notebook/source.ts";
import { buildCards } from "../../lib/research/scope.ts";
import { closureOf, contractOf, wordBudget, type Lineage } from "../../lib/script/derive.ts";
import { BASELINE } from "../../lib/script/versions.ts";
import { serverPart } from "../../app/(studio)/projects/[id]/_part/port.ts";
import { partRecs, resetParts } from "../../app/(studio)/projects/[id]/_part/fixture.ts";
import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import { fixtureProduce } from "../../app/(studio)/projects/_port/port.ts";
import { resetProduce } from "../../app/(studio)/projects/_port/fixture.ts";
import { makeRealProduce } from "../../app/(studio)/projects/_port/real.ts";

// TIGER S3 - a Short derived from one claim, as its own project, held to the derived-short
// contract. Both sides, DRY: the fixture universe and a kernel in a temp file. Nothing here opens
// the operator's store (GRAVITONE_STORE_PATH is a temp file for the process; the kernel below is
// its own temp file).

const NOW = Date.parse("2026-11-22T09:00:00Z");
const PARENT = "why-bitcoin";
// r2: the treasury flywheel reversal - what it rests on, and the required steel-man with its own support.
const CLOSURE_R2 = ["f-mnav", "f-mstr-drop", "f-mstr-sold", "f-mstr-defence", "f-supply-2pct", "m-treasury-flywheel", "r2", "steel-man"];
const from = (o: Partial<DeriveFrom> = {}): DeriveFrom => ({ projectId: PARENT, versionId: BASELINE.id, cardId: "r2", targetS: 45, wpm: 150, ...o });

async function must<T>(p: Result<T> | Promise<Result<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const viewOf = async (r: Result<{ kind: string; view?: PartView; current?: PartView }> | Promise<Result<{ kind: string; view?: PartView; current?: PartView }>>): Promise<PartView> => {
  const o = await must(r);
  const v = o.view ?? o.current;
  if (v === undefined || o.kind === "conflict") throw new Error(`expected applied, got ${o.kind}`);
  return v;
};
const doc = (v: PartView) => {
  if (v.kind !== "script" || v.data.face !== "document") throw new Error("not the beat document");
  return v.data;
};
const board = (v: PartView) => {
  if (v.kind !== "research" || v.data.face !== "notebook") throw new Error("not the notebook");
  return v.data;
};
const verdictOf = (fs: readonly Finding[], rule: string) => fs.find((f) => f.rule === rule)?.verdict;

describe("the closure and the contract (lib/script/derive.ts)", () => {
  const source = fixtureSource();
  const cards = buildCards(source);
  const lineage: Lineage = { parentId: PARENT, parentTitle: "p", versionId: BASELINE.id, scopeDigest: "d", focal: "r2", targetS: 45, wpm: 150, closure: closureOf(cards, source, ["r2"]) };
  const clean = { id: "c1", durationS: 44, words: 100, beats: [{ at: "0:00", kind: "hook" as const }, { at: "0:10", kind: "turn" as const }, { at: "0:40", kind: "close" as const }] };

  it("closes a card over what it rests on, its qualifiers and contests, and the required steel-man", () => {
    expect([...lineage.closure].sort()).toEqual([...CLOSURE_R2].sort());
    // contests run both ways: either end of the contested pair brings the other.
    expect(closureOf(cards, source, ["f-whale-absorb"])).toContain("f-midtier-distribute");
    expect(closureOf(cards, source, ["f-midtier-distribute"])).toContain("f-whale-absorb");
  });

  it("budgets floor(s x wpm / 60) words: 113 words at 45 s and 150 wpm is a violation, 112 passes", () => {
    expect(wordBudget(45, 150)).toBe(112);
    expect(verdictOf(contractOf({ ...clean, words: 113 }, {}, lineage, {}).findings, "word budget")).toBe("violation");
    expect(verdictOf(contractOf({ ...clean, words: 112 }, {}, lineage, {}).findings, "word budget")).toBe("pass");
    expect(verdictOf(contractOf({ ...clean, durationS: 46 }, {}, lineage, {}).findings, "runtime")).toBe("violation");
    expect(verdictOf(contractOf({ ...clean, beats: [{ at: "0:02", kind: "hook" }] }, {}, lineage, {}).findings, "hook")).toBe("violation");
  });

  it("reads a card attributed outside the closure as a violation, except at the close (the withheld new question)", () => {
    expect(verdictOf(contractOf(clean, { "0:10": ["f-ath"] }, lineage, {}).findings, "attribution")).toBe("violation");
    expect(verdictOf(contractOf(clean, { "0:10": ["r2"], "0:40": ["f-drawdown"] }, lineage, {}).findings, "attribution")).toBe("pass");
  });

  it("reads the four contract rules unmeasured until decided, and a render's own pass only as its quote", () => {
    const k = contractOf({ ...clean, checks: [{ label: "complete on its own", state: "pass", detail: "answers it" }] }, {}, lineage, {});
    expect(k.undecided).toEqual([...CONTRACT_RULES]);
    const complete = k.findings.find((f) => f.rule === "complete alone");
    expect(complete).toMatchObject({ verdict: "unmeasured", quote: "pass: answers it" });
    const decided = contractOf(clean, {}, lineage, { c1: { "complete-alone": { verdict: "fail", at: 1 } } });
    expect(decided).toMatchObject({ failed: 1, undecided: ["withheld-differs", "pointer-last", "no-parent-dependence"] });
  });

  it("admits a derivation at the compose door with one focus only", () => {
    expect(composeInputSchema.safeParse({ recipe: "film/short-form-clip", from: from() }).success).toBe(true);
    expect(composeInputSchema.safeParse({ recipe: "film/short-form-clip", from: { ...from(), beatAt: "0:12" } }).success).toBe(false);
  });
});

/* ── the fixture side ─────────────────────────────────────────────────────── */

describe("deriving on the fixture side", () => {
  beforeEach(() => {
    resetProduce(NOW);
    resetParts();
  });
  const produce = fixtureProduce();
  const part = serverPart();

  const derive = async (o: Partial<DeriveFrom> = {}): Promise<string> => (await must(produce.compose({ recipe: "film/short-form-clip", from: from(o) }))).id;

  it("makes a short-form-clip project from why-bitcoin r2 at 45 s: research READY on the closure, no research job enqueued, research not bought", async () => {
    const id = await derive();
    const plan = await must(produce.loadPlan({ id }));
    expect(plan.project.recipe).toBe("film/short-form-clip");
    expect(plan.project.runtimeS).toBe(45);
    const research = plan.parts.find((p) => p.kind === "research");
    expect(research).toMatchObject({ state: "ratified", jobState: "done" });
    expect(plan.parts.filter((p) => p.kind !== "research" && "jobId" in p && p.jobId !== undefined)).toEqual([]);
    const jobs = (await must(produce.listJobs())).filter((j) => j.projectId === id);
    expect(jobs.map((j) => [j.partId, j.state])).toEqual([[research?.id, "done"]]);
    const receipt = await must(produce.planReceipt({ id }));
    expect(receipt.lines.some((l) => l.key === research?.id)).toBe(false);
    expect(receipt.lines.map((l) => l.label)).toContain("script");
    const v = await must(part.loadPart({ projectId: id, key: "research" }));
    expect(v.verdict).toMatchObject({ state: "ready", codes: [{ code: "scope-confirmed" }] });
    const b = board(v);
    expect([...(b.lineage?.closure ?? [])].sort()).toEqual([...CLOSURE_R2].sort());
    expect(b.cards.filter((c) => c.scope === "in").map((c) => c.id).sort()).toEqual([...CLOSURE_R2].sort());
    expect(b.lineage).toMatchObject({ parentId: PARENT, versionId: BASELINE.id, focal: "r2", moved: false });
    const recs = await must(partRecs(id, NOW));
    expect(recs.research.log.map((e) => [e.kind, e.by])).toEqual([["job", "derive:why-bitcoin"]]);
  });

  it("refuses a 90 s target by the compose band, an unaccepted version, and a card that is not there", async () => {
    const band = await produce.compose({ recipe: "film/short-form-clip", from: from({ targetS: 90 }) });
    expect(band.ok ? "" : band.error).toMatchObject({ code: "refused" });
    expect(band.ok ? "" : band.error.message).toContain("15-60 s");
    const version = await produce.compose({ recipe: "film/short-form-clip", from: from({ versionId: "v9" }) });
    expect(version.ok ? "" : version.error.code).toBe("conflict");
    const card = await produce.compose({ recipe: "film/short-form-clip", from: from({ cardId: "nope" }) });
    expect(card.ok ? "" : card.error.code).toBe("not-found");
  });

  it("composes the parent's short dry, holds it to the contract, and reads READY only once four rules are decided", async () => {
    const id = await derive();
    const r = await must(part.actReceipt({ projectId: id, key: "script", act: "compose-candidates" }));
    const composed = await viewOf(part.act({ projectId: id, key: "script", act: "compose-candidates", token: r.token }));
    const c = doc(composed).candidates.find((x) => x.id === "derived-short");
    expect(c?.derivedFrom).toEqual({ id: "reversal-chain", beat: "Movement 2, turn 2 — the treasury flywheel reversing" });
    let v = await viewOf(part.opPart({ projectId: id, key: "script", baseRev: composed.rev, op: { op: "adopt", candidateId: "derived-short" } }));
    const k = doc(v).candidates.find((x) => x.id === "derived-short")?.contract;
    expect(["runtime", "word budget", "hook", "attribution"].map((rule) => verdictOf(k?.findings ?? [], rule))).toEqual(["pass", "pass", "pass", "pass"]);
    expect(v.verdict).toMatchObject({ state: "working", codes: [{ code: "contract-undecided" }] });
    for (const rule of CONTRACT_RULES) {
      expect(v.verdict.state).toBe("working");
      v = await viewOf(part.opPart({ projectId: id, key: "script", baseRev: v.rev, op: { op: "decide-check", rule, verdict: "pass" } }));
    }
    expect(v.verdict).toMatchObject({ state: "ready", codes: [{ code: "candidate-adopted" }] });
    expect(v.ops[0]).toMatchObject({ label: "no-parent-dependence pass", by: "operator" });
    expect(doc(v).lineage).toMatchObject({ parentId: PARENT, moved: false });
  });

  it("reads over-budget words and attribution outside the closure as violations on the derived short", async () => {
    const run = async (o: Partial<DeriveFrom>) => {
      const id = await derive(o);
      const r = await must(part.actReceipt({ projectId: id, key: "script", act: "compose-candidates" }));
      const composed = await viewOf(part.act({ projectId: id, key: "script", act: "compose-candidates", token: r.token }));
      return viewOf(part.opPart({ projectId: id, key: "script", baseRev: composed.rev, op: { op: "adopt", candidateId: "derived-short" } }));
    };
    const slow = await run({ wpm: 140 });
    expect(verdictOf(doc(slow).candidates[0]?.contract?.findings ?? [], "word budget")).toBe("violation");
    expect(slow.verdict).toMatchObject({ state: "blocked", codes: [{ code: "contract-violation" }] });
    const narrow = await run({ cardId: "f-mnav" });
    const att = doc(narrow).candidates[0]?.contract?.findings.find((f) => f.rule === "attribution");
    expect(att).toMatchObject({ verdict: "violation", at: "0:00" });
    expect(att?.detail).toContain("r2");
  });

  it("marks the lineage moved once the parent descopes a card", async () => {
    const id = await derive();
    expect(board(await must(part.loadPart({ projectId: id, key: "research" }))).lineage?.moved).toBe(false);
    const p = await must(part.loadPart({ projectId: PARENT, key: "research" }));
    await viewOf(part.opPart({ projectId: PARENT, key: "research", baseRev: p.rev, op: { op: "descope", cardId: "f-ath" } }));
    expect(board(await must(part.loadPart({ projectId: id, key: "research" }))).lineage?.moved).toBe(true);
    expect(doc(await must(part.loadPart({ projectId: id, key: "script" }))).lineage?.moved).toBe(true);
  });
});

/* ── the kernel side ──────────────────────────────────────────────────────── */

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
let open: Kernel[] = [];
afterEach(() => {
  for (const k of open) k.close();
  open = [];
});

async function realWorld(): Promise<{ store: Store; produce: ReturnType<typeof makeRealProduce>; part: ReturnType<typeof makeRealPart> }> {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-derive-"));
  dirs.push(dir);
  const k = openKernel(path.join(dir, "k.sqlite"));
  if (!k.ok) throw k.error;
  open.push(k.value);
  const store = k.value.store;
  const c = kernelCompose(store, { recipe: "film/short-educational-video", title: "Why the Bitcoin price does not rise" }, { kind: "operator", id: "op" }, { id: PARENT });
  if (!c.ok) throw c.error;
  let n = 0;
  const produce = makeRealProduce({ store: () => ok(store), strips: () => err("unavailable", "no strips here"), env: () => ({ GRAVITONE_DRY_ONLY: "1" }), now: () => NOW, cwd: () => dir, mint: () => `t${++n}` });
  const part = makeRealPart({ store: () => ok(store), now: () => NOW, gates: { store: () => ok(store), blobs: () => blobStore(path.join(dir, "blobs")), now: () => NOW } });
  // The parent's notebook, by its dry research run.
  const r = await must(part.actReceipt({ projectId: PARENT, key: "research", act: "run-research" }));
  await viewOf(part.act({ projectId: PARENT, key: "research", act: "run-research", token: r.token }));
  return { store, produce, part };
}

describe("deriving on the kernel", () => {
  it("lands the child in one transaction: research recorded done by derive:why-bitcoin, nothing enqueued, READY on the closure", async () => {
    const { store, produce, part } = await realWorld();
    const { id } = await must(produce.compose({ recipe: "film/short-form-clip", from: from() }));
    const plan = await must(produce.loadPlan({ id }));
    expect(plan.project).toMatchObject({ recipe: "film/short-form-clip", runtimeS: 45 });
    const research = plan.parts.find((p) => p.kind === "research");
    expect(research).toMatchObject({ state: "ratified", jobState: "done" });
    expect(plan.totals.spentUsd).toBe(0);
    const jobs = await must(store.read((r) => r.all("SELECT id, state FROM jobs WHERE id LIKE ?", `job:part:${id}/%`)));
    expect(jobs).toEqual([{ id: `job:part:${id}/research`, state: "done" }]);
    const imported = await must(store.read((r) => r.all("SELECT type FROM events WHERE subject_id = ? ORDER BY seq", `job:part:${id}/research`)));
    expect(imported.map((e) => e["type"])).toContain("job.imported");
    const rows = await must(store.read((r) => r.all("SELECT act, by, label FROM part_ops WHERE project_id = ?", id)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ act: "land", label: "derived from Why the Bitcoin price does not rise" });
    expect(String(rows[0]?.["by"])).toContain("derive:why-bitcoin");
    const receipt = await must(produce.planReceipt({ id }));
    expect(receipt.lines.some((l) => l.key === `${id}/research`)).toBe(false);
    expect(receipt.lines.map((l) => l.label)).toContain("script");
    const v = await must(part.loadPart({ projectId: id, key: "research" }));
    expect(v.verdict).toMatchObject({ state: "ready", codes: [{ code: "scope-confirmed" }] });
    expect(board(v).cards.filter((c) => c.scope === "in").map((c) => c.id).sort()).toEqual([...CLOSURE_R2].sort());
    expect(board(v).lineage).toMatchObject({ parentId: PARENT, focal: "r2", moved: false });
  });

  it("refuses a 90 s target, writing nothing", async () => {
    const { store, produce } = await realWorld();
    const r = await produce.compose({ recipe: "film/short-form-clip", from: from({ targetS: 90 }) });
    expect(r.ok ? "" : r.error.code).toBe("refused");
    expect(await must(store.read((x) => x.all("SELECT id FROM projects")))).toEqual([{ id: PARENT }]);
  });

  it("holds the composed short working on contract-undecided until four decide-check ops, then READY; a parent descope moves the lineage", async () => {
    const { produce, part } = await realWorld();
    const { id } = await must(produce.compose({ recipe: "film/short-form-clip", from: from() }));
    const r = await must(part.actReceipt({ projectId: id, key: "script", act: "compose-candidates" }));
    const composed = await viewOf(part.act({ projectId: id, key: "script", act: "compose-candidates", token: r.token }));
    expect(doc(composed).candidates.map((c) => c.id)).toEqual(["derived-short"]);
    let v = await viewOf(part.opPart({ projectId: id, key: "script", baseRev: composed.rev, op: { op: "adopt", candidateId: "derived-short" } }));
    expect(v.verdict).toMatchObject({ state: "working", codes: [{ code: "contract-undecided" }] });
    for (const rule of CONTRACT_RULES) v = await viewOf(part.opPart({ projectId: id, key: "script", baseRev: v.rev, op: { op: "decide-check", rule, verdict: "pass" }, }, { who: "lena" }));
    expect(v.verdict).toMatchObject({ state: "ready" });
    expect(v.ops[0]).toMatchObject({ label: "no-parent-dependence pass" });
    expect(JSON.stringify(v.ops[0]?.by)).toContain("lena");
    const p = await must(part.loadPart({ projectId: PARENT, key: "research" }));
    await viewOf(part.opPart({ projectId: PARENT, key: "research", baseRev: p.rev, op: { op: "descope", cardId: "f-ath" } }));
    expect(board(await must(part.loadPart({ projectId: id, key: "research" }))).lineage?.moved).toBe(true);
    expect(doc(await must(part.loadPart({ projectId: id, key: "script" }))).lineage?.moved).toBe(true);
  });
});
