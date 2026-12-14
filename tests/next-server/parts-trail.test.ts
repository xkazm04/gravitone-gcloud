import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ok, type Result } from "@gt/domain/errors";
import type { FramesBoard, PartDiff, PartOp, PartOpResult, PartReceipt, PartView } from "@gt/domain/partView";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { digestOf } from "@gt/kernel/parts/core";
import { partRow, readPart, writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";

import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import { loadPart, opPart, partRec, resetParts, undoPart } from "../../app/(studio)/projects/[id]/_part/fixture.ts";
import { actReceipt, confirmAct } from "../../app/(studio)/projects/[id]/_part/fixtureActs.ts";
import { recAt } from "../../app/(studio)/projects/[id]/_part/fixtureHistory.ts";
import { diffPart, revertPart } from "../../app/(studio)/projects/[id]/_part/fixtureTrail.ts";
import { diffData } from "../../app/(studio)/projects/[id]/_part/trailDiff.ts";

// THE TRAIL (tiger C1), on BOTH sides: every write a part's log holds is on the view's history - a
// job's landing by its job id, dry, with what it spent - a landing's diff reads in the view's own
// terms and touches only what it rendered, a revert is an operator's op that puts the landing's
// BEFORE back (⌫ re-applies the landing), refused with the writer named once a person moved the
// record since, and refused outright for a gate's cull.

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
let open: Kernel[] = [];
afterEach(() => {
  for (const k of open) k.close();
  open = [];
});
beforeEach(() => resetParts());

const OP = { kind: "operator", id: "op" } as const;
const NOW = Date.parse("2026-10-16T09:00:00Z");

type R<T> = Result<T> | Promise<Result<T>>;
type At = { readonly projectId: string; readonly key: string };
/** The verbs a side answers, as the tests drive them. */
type Side = {
  readonly name: string;
  readonly at: At;
  readonly loadPart: (i: At) => R<PartView>;
  readonly opPart: (i: At & { baseRev: number; op: PartOp }) => R<PartOpResult>;
  readonly undoPart: (i: At & { baseRev: number }) => R<PartOpResult>;
  readonly diffPart: (i: At & { n: number; against?: number }) => R<PartDiff>;
  readonly revertPart: (i: At & { baseRev: number; n: number }) => R<PartOpResult>;
  readonly actReceipt: (i: At & { act: "render-plate"; target: string }) => R<PartReceipt>;
  readonly act: (i: At & { act: "render-plate"; target: string; token: string }) => R<{ kind: string; jobId?: string }>;
  /** The part's record now, and as it stood before row n (the real side's frames record). */
  readonly recordNow: () => string;
  readonly recordBefore: (n: number) => string;
};

const unit = (id: string, at: string) => ({
  id,
  sourceId: "r1",
  beatRef: { at },
  ordinal: 1,
  ofBeat: 1,
  startS: 0,
  holdS: 5,
  kind: "beat",
  beatKind: "hook",
  title: `beat ${id}`,
  line: "a line",
  plate: { subject: `a wide quiet field of soft grey shapes, ${id}`, state: "empty" },
  clip: { status: "not-started", motion: "" },
  elements: [],
  texts: [],
});

function realSide(): Side & { store: Store } {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-trail-"));
  dirs.push(dir);
  const k = openKernel(path.join(dir, "k.sqlite"));
  if (!k.ok) throw k.error;
  open.push(k.value);
  const store = k.value.store;
  const c = compose(store, { recipe: "film/short-educational-video" }, OP, { id: "tr" });
  if (!c.ok) throw c.error;
  const seed = writePart(store, { projectId: "tr", partId: "tr/frames", baseRev: "current", act: "land", op: { seed: true }, label: "seed", by: { kind: "machine", id: "seed" }, next: () => ok({ frames: { units: [unit("u1", "0:00"), unit("u2", "0:05")], renderId: "r1" } }) });
  if (!seed.ok) throw seed.error;
  const port = makeRealPart({ store: () => ok(store), now: () => NOW, actWaitMs: 60_000, gates: { store: () => ok(store), blobs: () => blobStore(path.join(dir, "blobs")), now: () => NOW } });
  const frames = (): string => {
    const s = readPart(store, { projectId: "tr", partId: "tr/frames" });
    if (!s.ok) throw s.error;
    return digestOf(s.value.records.get("frames"));
  };
  const before = (n: number): string => {
    const r = store.read((t) => partRow(t, { projectId: "tr", partId: "tr/frames" }, n));
    if (!r.ok || !r.value.ok) throw new Error("no row");
    return digestOf(r.value.value.row.writes.find((w) => w.key === "frames")?.before);
  };
  return { name: "real", at: { projectId: "tr", key: "frames" }, store, ...port, recordNow: frames, recordBefore: before } as Side & { store: Store };
}

function fixtureSide(projectId = "glass-harbor-cinematic"): Side {
  const at = { projectId, key: "frames" };
  const rec = () => {
    const p = partRec(projectId, "frames", NOW);
    if (!p.ok) throw p.error;
    return p.value.rec;
  };
  return {
    name: "fixture",
    at,
    loadPart: (i) => loadPart(i.projectId, i.key, NOW),
    opPart: (i) => opPart(i.projectId, i.key, i.baseRev, i.op, NOW),
    undoPart: (i) => undoPart(i.projectId, i.key, i.baseRev, NOW),
    diffPart: (i) => diffPart(i.projectId, i.key, i.n, NOW, i.against),
    revertPart: (i) => revertPart(i.projectId, i.key, i.baseRev, i.n, NOW),
    actReceipt: (i) => actReceipt(i.projectId, i.key, i.act, NOW, i.target),
    act: (i) => confirmAct(i.projectId, i.key, i.act, i.token, NOW, i.target),
    recordNow: () => JSON.stringify(rec().data),
    recordBefore: (n) => JSON.stringify(recAt(rec(), n - 1)),
  };
}

async function must<T>(p: R<T>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
async function applied(p: R<PartOpResult>): Promise<PartView> {
  const o = await must(p);
  if (o.kind !== "applied") throw new Error("expected applied, got conflict");
  return o.view;
}
const board = (v: PartView): FramesBoard => {
  if (v.kind !== "frames" || v.data.face === "takes") throw new Error(`not a frames board: ${v.kind}`);
  return v.data;
};

/** Render one plate through the receipt flow; the job id it landed as. */
async function render(side: Side, target: string): Promise<string> {
  const r = await must(side.actReceipt({ ...side.at, act: "render-plate", target }));
  const l = await must(side.act({ ...side.at, act: "render-plate", target, token: r.token }));
  if (l.kind !== "launched" || l.jobId === undefined) throw new Error(`not launched: ${l.kind}`);
  return l.jobId;
}

const SIDES: readonly (() => Side)[] = [realSide, () => fixtureSide()];

describe.each(SIDES.map((f) => [f().name, f] as const))("the trail - %s side", (_name, make) => {
  it("lists two dry landings by their job ids; the second's diff touches only its own plate; a revert puts its before back and ⌫ restores it", async () => {
    const side = make();
    const v0 = await must(side.loadPart(side.at));
    const [u1, u2] = board(v0).units.map((u) => u.id);
    if (u1 === undefined || u2 === undefined) throw new Error("two units");
    const j1 = await render(side, u1);
    const j2 = await render(side, u2);
    const v = await must(side.loadPart(side.at));
    const lands = v.history.filter((l) => l.act === "land" && (l.by === j1 || l.by === j2));
    expect(lands.map((l) => l.by)).toEqual([j2, j1]);
    for (const l of lands) expect(l).toMatchObject({ actor: "machine", gate: false, job: { mode: "dry", usd: 0 } });
    const n2 = lands[0]?.n ?? 0;

    const d = await must(side.diffPart({ ...side.at, n: n2 }));
    expect(d.changes.length).toBeGreaterThan(0);
    expect(d.changes.every((c) => c.path.includes(u2))).toBe(true);
    expect(d.changes.some((c) => c.path.includes(u1))).toBe(false);
    expect(d.changes.find((c) => c.path.join(".") === `units.${u2}.plate.state`)).toMatchObject({ before: "empty", after: "ready" });
    // Two landings of one act, compared: u1's plate came with the first, u2's with the second.
    const both = await must(side.diffPart({ ...side.at, n: n2, against: lands[1]?.n ?? 0 }));
    expect(both.changes.some((c) => c.path.includes(u2))).toBe(true);

    const before = side.recordBefore(n2);
    const reverted = await applied(side.revertPart({ ...side.at, baseRev: v.rev, n: n2 }));
    expect(side.recordNow()).toBe(before);
    expect(board(reverted).units.find((u) => u.id === u2)?.plate.state).toBe("empty");
    expect(reverted.ops[0]?.label).toMatch(/^revert /);
    expect(reverted.history[0]).toMatchObject({ act: "op", actor: "operator" });
    const back = await applied(side.undoPart({ ...side.at, baseRev: reverted.rev }));
    expect(board(back).units.find((u) => u.id === u2)?.plate.state).toBe("ready");
    expect(board(back).units.find((u) => u.id === u1)?.plate.state).toBe("ready");
  });

  it("refuses a revert once a person moved the record since, naming them; refuses an op; a stale rev writes nothing", async () => {
    const side = make();
    const v0 = await must(side.loadPart(side.at));
    const u2 = board(v0).units[1]?.id ?? "";
    await render(side, u2);
    const v1 = await must(side.loadPart(side.at));
    const n = v1.history[0]?.n ?? 0;
    const edited = await applied(side.opPart({ ...side.at, baseRev: v1.rev, op: { op: "set-subject", unitId: u2, subject: "two bars, one fallen" } }));
    const label = edited.ops[0]?.label ?? "";
    const r = await side.revertPart({ ...side.at, baseRev: edited.rev, n });
    expect(r.ok ? "" : r.error.code).toBe("conflict");
    expect(r.ok ? "" : r.error.message).toContain(`was rewritten by operator: ${label} since`);
    const op = await side.revertPart({ ...side.at, baseRev: edited.rev, n: edited.history[0]?.n ?? 0 });
    expect(op.ok ? "" : op.error.code).toBe("refused");
    const stale = await must(side.revertPart({ ...side.at, baseRev: v1.rev, n }));
    expect(stale.kind).toBe("conflict");
  });
});

describe("a gate's cull is the Board's", () => {
  it("real: a landing by a gate packet is on the trail as a gate line, and its revert is refused", async () => {
    const side = realSide();
    const v0 = await must(side.loadPart(side.at));
    const ids = board(v0).units.map((u) => u.id);
    const s = await must(readPart(side.store, { projectId: "tr", partId: "tr/frames" }));
    const f = s.records.get("frames") as { units: { plate: object }[] };
    const culled = { ...f, units: f.units.map((u) => ({ ...u, plate: { ...u.plate, state: "empty", rejected: { packetId: "pkt:step:g1", at: "" } } })) };
    const w = writePart(side.store, { projectId: "tr", partId: "tr/frames", baseRev: "current", act: "land", op: { gate: "pkt:step:g1" }, label: "gate pkt:step:g1", by: { kind: "machine", id: "board" }, next: () => ok({ frames: culled }) });
    if (!w.ok) throw w.error;
    const v = await must(side.loadPart(side.at));
    expect(v.history[0]).toMatchObject({ act: "land", gate: true, by: "board" });
    expect(ids.length).toBe(2);
    const r = await side.revertPart({ ...side.at, baseRev: v.rev, n: v.history[0]?.n ?? 0 });
    expect(r.ok ? "" : r.error.code).toBe("refused");
  });

  it("fixture: the tariff's culled plates land as a gate line, and its revert is refused", async () => {
    const side = fixtureSide("the-quiet-tariff");
    const v = await must(side.loadPart(side.at));
    const cull = v.history.find((l) => l.gate);
    expect(cull).toMatchObject({ act: "land", actor: "machine" });
    const r = await side.revertPart({ ...side.at, baseRev: v.rev, n: cull?.n ?? 0 });
    expect(r.ok ? "" : r.error.code).toBe("refused");
  });
});

describe("the keyed differ", () => {
  it("matches list elements by id, reports at the deepest node, and counts a derived tally only when nothing else moved", () => {
    const a = { tally: { composed: 0 }, units: [{ id: "a", plate: { state: "empty" } }, { id: "b", plate: { state: "empty" } }] };
    const b = { tally: { composed: 1 }, units: [{ id: "b", plate: { state: "ready" } }, { id: "a", plate: { state: "empty" } }, { id: "c", plate: { state: "empty" } }] };
    const d = diffData(a, b);
    expect(d.changes).toEqual([
      { path: ["units", "b", "plate", "state"], before: "empty", after: "ready" },
      { path: ["units", "c"], before: null, after: '{"id":"c","plate":{"state":"empty"}}' },
    ]);
    expect(diffData({ tally: { n: 1 } }, { tally: { n: 2 } }).changes).toEqual([{ path: ["tally", "n"], before: "1", after: "2" }]);
  });
});

describe("an agent on the log (tiger S2), both sides", () => {
  const ATHENA = { kind: "agent", id: "athena" } as const;
  type Edit = { op: (rev: number, op: PartOp, agent: boolean) => R<PartOpResult>; undo: (rev: number, agent: boolean) => R<PartOpResult>; load: () => R<PartView> };
  const real = (): Edit => {
    const side = realSide();
    const port = makeRealPart({ store: () => ok(side.store), now: () => NOW, gates: { store: () => ok(side.store), blobs: () => blobStore(path.join(tmpdir(), "gt-trail-none")), now: () => NOW } });
    const who = (agent: boolean) => (agent ? { who: ATHENA.id, kind: ATHENA.kind } : undefined);
    return { op: (rev, op, agent) => port.opPart({ ...side.at, baseRev: rev, op }, who(agent)), undo: (rev, agent) => port.undoPart({ ...side.at, baseRev: rev }, who(agent)), load: () => port.loadPart(side.at) };
  };
  const fixture = (): Edit => {
    const at = fixtureSide().at;
    const by = (agent: boolean) => (agent ? ATHENA : undefined);
    return { op: (rev, op, agent) => opPart(at.projectId, at.key, rev, op, NOW, by(agent)), undo: (rev, agent) => undoPart(at.projectId, at.key, rev, NOW, by(agent)), load: () => loadPart(at.projectId, at.key, NOW) };
  };

  it.each([
    ["real", real],
    ["fixture", fixture],
  ] as const)("%s: an agent's op is on the trail by its name; it may not undo a person's op, only its own", async (_n, make) => {
    const e = make();
    const v0 = await must(e.load());
    const [u1, u2] = board(v0).units.map((u) => u.id);
    const a = await applied(e.op(v0.rev, { op: "set-subject", unitId: u1 ?? "", subject: "one tall bar" }, true));
    expect(a.history[0]).toMatchObject({ act: "op", by: "athena", actor: "agent" });
    expect(a.ops[0]?.by).toBe("athena");
    const p = await applied(e.op(a.rev, { op: "set-subject", unitId: u2 ?? "", subject: "two bars" }, false));
    const refused = await e.undo(p.rev, true);
    expect(refused.ok ? "" : refused.error.code).toBe("refused");
    expect(refused.ok ? "" : refused.error.message).toContain("athena undoes only its own op");
    const mine = await applied(e.undo(p.rev, false));
    const own = await applied(e.undo(mine.rev, true));
    expect(own.ops).toEqual([]);
    expect(own.history[0]).toMatchObject({ act: "undo", by: "athena", actor: "agent" });
  });
});
