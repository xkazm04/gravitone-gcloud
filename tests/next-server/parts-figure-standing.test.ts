import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ok, type Result } from "@gt/domain/errors";
import type { FramesBoard, PartOp, PartView } from "@gt/domain/partView";
import { blobStore } from "@gt/kernel/blob";
import { loadJob, putJob } from "@gt/kernel/job";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { writePart } from "@gt/kernel/parts/driver";
import { launchProject, planReceipt } from "@gt/kernel/records/launch";
import { compose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";

import { openReadyGates, type GateDeps } from "../../lib/parts/gates.ts";
import { citationOf, standingOf } from "../../lib/research/standing.ts";
import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import { loadPart, opPart, resetParts } from "../../app/(studio)/projects/[id]/_part/fixture.ts";
import { actReceipt, confirmAct } from "../../app/(studio)/projects/[id]/_part/fixtureActs.ts";
import { researchRecords } from "../../app/(studio)/projects/[id]/_part/realResearch.ts";
import type { ResearchRec } from "../../app/(studio)/projects/[id]/_part/fixtureResearch.ts";
import { tariffSource } from "../../app/(studio)/projects/[id]/_part/fixtureWorld/tariff.ts";
import { resetProduce } from "../../app/(studio)/projects/_port/fixture.ts";

// A FIGURE'S CITATION CARRIES ITS CARD'S STANDING AT READ TIME (tiger C2; registry
// evidence-bound-visuals, figure-must-cite-a-fact + precision-limit-propagation). A figure bound
// to a card that Research has since descoped no longer counts as sourced: the frames verdict
// names it and holds READY, so the gate does not open on it; restoring the card restores READY;
// a card graded low reads figure-weak; and the operator's bind follows the rule the direction
// pass already obeys (lib/frames/sceneSpec.ts `outdrawsGrade`). Both sides, the same codes.

const NOW = Date.parse("2026-11-09T09:00:00Z");
const OP = { kind: "operator", id: "op" } as const;
const AUTHOR = { by: "operator", surface: "board", who: "op" } as const;

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const board = (v: PartView): FramesBoard => {
  if (v.kind !== "frames" || v.data.face === "takes") throw new Error(`not a frames board: ${v.kind}`);
  return v.data;
};
const codes = (v: PartView): string[] => v.verdict.codes.map((c) => c.code);
const figures = (v: PartView) => board(v).units.flatMap((u) => u.layers.filter((l) => l.layer === "text" && l.role === "figure").map((l) => ({ unitId: u.id, textId: l.id })));

/* ── the fixture side ─────────────────────────────────────────────────────── */

describe("fixture: the quiet tariff's frames read their figures' cards now", () => {
  const P = "the-quiet-tariff";
  beforeEach(() => {
    resetProduce(NOW);
    resetParts();
  });
  const load = (key: string) => must(loadPart(P, key, NOW));
  const op = (key: string, o: PartOp) => {
    const v = load(key);
    return opPart(P, key, v.rev, o, NOW);
  };
  const applied = (key: string, o: PartOp): PartView => {
    const r = must(op(key, o));
    if (r.kind !== "applied") throw new Error("conflict");
    return r.view;
  };
  function plated(): PartView {
    const receipt = must(actReceipt(P, "frames", "render-plates", NOW));
    must(confirmAct(P, "frames", "render-plates", receipt.token, NOW));
    let v = load("frames");
    if (figures(v).length === 0) {
      const u = board(v).units[0];
      if (u === undefined) throw new Error("no unit");
      v = applied("frames", { op: "add-text", unitId: u.id, role: "figure" });
    }
    return v;
  }

  it("is READY with every figure on a sound card, working with figure-descoped once that card is cut, and READY again on restore", () => {
    let v = plated();
    for (const f of figures(v)) v = applied("frames", { op: "bind-fact", ...f, factId: "f-threshold" });
    expect(v.verdict.state).toBe("ready");
    expect(codes(v)).not.toContain("figure-descoped");

    applied("research", { op: "descope", cardId: "f-threshold" });
    v = load("frames");
    expect(v.verdict.state).toBe("working");
    const n = figures(v).length;
    expect(v.verdict.codes).toContainEqual({ code: "figure-descoped", text: n === 1 ? "1 figure rests on a descoped card" : `${n} figures rest on descoped cards` });
    expect(board(v).units.flatMap((u) => u.layers).filter((l) => l.standing === "out")).toHaveLength(n);
    expect(board(v).facts.find((f) => f.id === "f-threshold")?.scope).toBe("out");

    applied("research", { op: "restore", cardId: "f-threshold" });
    v = load("frames");
    expect(v.verdict.state).toBe("ready");
    expect(board(v).facts.find((f) => f.id === "f-threshold")?.scope).toBe("in");
  });

  it("refuses a bind to a descoped card and a figure drawn exact from a low-graded fact", () => {
    const v = plated();
    const f = figures(v)[0];
    if (f === undefined) throw new Error("no figure");
    applied("research", { op: "descope", cardId: "f-volume" });
    const out = op("frames", { op: "bind-fact", ...f, factId: "f-volume" });
    expect(out.ok ? "applied" : out.error.message).toBe("f-volume is out of scope in Research");
    const low = op("frames", { op: "bind-fact", ...f, factId: "f-share" });
    expect(low.ok ? "applied" : low.error.code).toBe("invalid");
  });
});

/* ── the rule over the fixture's own record mapping ───────────────────────── */

describe("standingOf over the records a ResearchRec is stored as", () => {
  const rec = (over: Partial<ResearchRec> = {}): ResearchRec => ({
    choice: "notebook", topic: "t", base: tariffSource(), scope: {}, confirmed: {}, followUps: [], revisions: [], slots: null, picks: {}, spine: null,
    brief: { product: "", proposition: "", audience: "", tone: "", platform: "", cta: "", mustInclude: [] } as unknown as ResearchRec["brief"], ideas: [], ideasDigest: null, picked: null, ...over,
  });
  const recordsOf = (r: ResearchRec) => new Map(Object.entries(researchRecords(r)));

  it("reads a card graded down by an applied follow-up as low", () => {
    const st = standingOf(recordsOf(rec()));
    expect(st === null ? null : citationOf(st, "f-volume")).toBe("sound");
    const down = rec({ revisions: [{ id: "rev-1", requestId: "fu-1", effects: [{ kind: "downgrades", targetId: "f-volume", note: "one press report" }], decided: { 0: "applied" }, at: "2026-11-09T09:00:00Z" }] });
    const st2 = standingOf(recordsOf(down));
    expect(st2 === null ? null : citationOf(st2, "f-volume")).toBe("low");
    expect(st2 === null ? null : citationOf(st2, "f-nowhere")).toBe("out");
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

const PLATE = { sha256: "a".repeat(64), bytes: 7, mime: "image/png" };
const unit = (id: string, startS: number, texts: readonly unknown[]) => ({
  id, sourceId: "cut-1", beatRef: { at: `0:${startS}` }, ordinal: 1, ofBeat: 1, startS, holdS: 15, kind: "beat", beatKind: "hook", title: id, line: "", plate: { state: "ready", blob: PLATE }, clip: { status: "not-started", motion: "" }, elements: [], texts,
});

function real(factId?: string): { store: Store; deps: GateDeps; port: ReturnType<typeof makeRealPart> } {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-standing-"));
  dirs.push(dir);
  const k = must(openKernel(path.join(dir, "k.sqlite")));
  kernels.push(k);
  const store = k.store;
  must(compose(store, { recipe: "film/trailer" }, OP, { id: "p1" }));
  const receipt = must(planReceipt(store, "p1", { mode: "dry" }, { now: NOW }));
  must(launchProject(store, { id: "p1", baseRev: 1, token: receipt.token, mode: "dry" }, OP, { now: NOW, dryOnly: true }));
  for (const part of ["research", "script", "frames"]) must(store.tx((t) => putJob(t, { ...loadJob(t, `job:part:p1/${part}`).job, state: "done" })));
  const deps: GateDeps = { store: () => ok(store), blobs: () => blobStore(path.join(dir, "blobs")), now: () => NOW };
  const src = tariffSource();
  must(
    writePart(store, {
      projectId: "p1", partId: "p1/research", baseRev: "current", act: "land", op: {}, label: "research", by: { kind: "machine", id: "job:test" },
      next: () => ok({ "research-notebook": { topic: "t", notebook: src.notebook, engine: null, followUps: [], revisions: [], source: { kind: src.kind, conclusions: src.conclusions, dimensions: src.dimensions, tags: src.tags, digest: src.digest } }, "research-scope": { scope: {}, confirmed: {}, digest: src.digest } }),
    }),
  );
  must(
    writePart(store, {
      projectId: "p1", partId: "p1/frames", baseRev: "current", act: "land", op: {}, label: "plates", by: { kind: "machine", id: "job:test" },
      next: () => ok({ frames: { renderId: "cut-1", units: [unit("u1", 0, [{ id: "t1", role: "figure", value: "$800", x: 6, y: 72, ...(factId === undefined ? {} : { factId }) }]), unit("u2", 15, [])] } }),
    }),
  );
  return { store, deps, port: makeRealPart({ store: () => ok(store), now: () => NOW, gates: deps }) };
}

async function realOp(port: ReturnType<typeof makeRealPart>, key: string, o: PartOp): Promise<Result<PartView>> {
  const v = must(await port.loadPart({ projectId: "p1", key }));
  const r = await port.opPart({ projectId: "p1", key, baseRev: v.rev, op: o });
  if (!r.ok) return r;
  return r.value.kind === "applied" ? ok(r.value.view) : ok(r.value.current);
}

describe("real: the frames verdict and gate read the card's standing now", () => {
  it("descope holds READY and opens no packet; restore opens it", async () => {
    // Research moves by a job's write (no part op, so no gate is kicked): the gate is asked here.
    const { store, deps, port } = real("f-threshold");
    const scope = (descoped: boolean) =>
      must(writePart(store, { projectId: "p1", partId: "p1/research", baseRev: "current", act: "land", op: {}, label: "scope", by: { kind: "machine", id: "job:scope" }, next: () => ok({ "research-scope": { scope: { "f-threshold": { descoped, liked: false, deepen: false } }, confirmed: {} } }) }));
    scope(true);
    const v = must(await port.loadPart({ projectId: "p1", key: "frames" }));
    expect(v.verdict.state).toBe("working");
    expect(v.verdict.codes).toContainEqual({ code: "figure-descoped", text: "1 figure rests on a descoped card" });
    expect(board(v).units[0]?.layers.find((l) => l.id === "t1")?.standing).toBe("out");
    // The gate reads the project's records, not the view: it does not open either.
    expect(must(await openReadyGates(deps, "p1", AUTHOR))).toEqual([]);

    scope(false);
    expect(must(await port.loadPart({ projectId: "p1", key: "frames" })).verdict.state).toBe("ready");
    expect(must(await openReadyGates(deps, "p1", AUTHOR))).toEqual(["pkt:step:p1/gate:frames"]);
  });

  it("the operator's bind to a sound card reads READY", async () => {
    const { port } = real();
    must(await realOp(port, "frames", { op: "bind-fact", unitId: "u1", textId: "t1", factId: "f-threshold" }));
    expect(must(await port.loadPart({ projectId: "p1", key: "frames" })).verdict.state).toBe("ready");
  });

  it("an applied downgrade to low reads figure-weak; the bind refuses descoped and low cards", async () => {
    const { store, port } = real();
    must(await realOp(port, "frames", { op: "bind-fact", unitId: "u1", textId: "t1", factId: "f-volume" }));
    must(
      writePart(store, {
        projectId: "p1", partId: "p1/research", baseRev: "current", act: "land", op: {}, label: "follow-up", by: { kind: "machine", id: "job:test2" },
        next: (cur) => {
          const nb = cur.records.get("research-notebook") ?? {};
          return ok({ "research-notebook": { ...nb, revisions: [{ id: "rev-1", requestId: "fu-1", effects: [{ kind: "downgrades", targetId: "f-volume", note: "one press report" }], decided: { 0: "applied" }, at: "2026-11-09T09:00:00Z" }] } });
        },
      }),
    );
    const v = must(await port.loadPart({ projectId: "p1", key: "frames" }));
    expect(v.verdict.state).toBe("working");
    expect(v.verdict.codes).toContainEqual({ code: "figure-weak", text: "1 figure rests on a low-graded card" });

    must(await realOp(port, "research", { op: "descope", cardId: "f-postal" }));
    const out = await realOp(port, "frames", { op: "bind-fact", unitId: "u1", textId: "t1", factId: "f-postal" });
    expect(out.ok ? "applied" : out.error.message).toBe("f-postal is out of scope in Research");
    const low = await realOp(port, "frames", { op: "bind-fact", unitId: "u1", textId: "t1", factId: "f-share" });
    expect(low.ok ? "applied" : low.error.code).toBe("invalid");
  });
});
