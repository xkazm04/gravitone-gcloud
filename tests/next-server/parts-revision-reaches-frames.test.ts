import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ok, type Result } from "@gt/domain/errors";
import type { FramesBoard, PartOp, PartView, UnitView } from "@gt/domain/partView";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";

import { explainerRender } from "../../lib/frames/frames.ts";
import { unitsFromRender } from "../../lib/frames/picture/unit.ts";
import { chainDigest, withBeatIds } from "../../lib/script/effective.ts";
import type { ScriptRender } from "../../lib/script/types.ts";
import { BASELINE, type Version } from "../../lib/script/versions.ts";
import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import { loadPart, opPart, resetParts } from "../../app/(studio)/projects/[id]/_part/fixture.ts";
import { actReceipt, confirmAct } from "../../app/(studio)/projects/[id]/_part/fixtureActs.ts";
import { write, type Rec } from "../../app/(studio)/projects/[id]/_part/fixtureLog.ts";
import type { ScriptRec } from "../../app/(studio)/projects/[id]/_part/fixtureScript.ts";
import { TARIFF_RENDERS, tariffSource } from "../../app/(studio)/projects/[id]/_part/fixtureWorld/tariff.ts";
import { resetProduce } from "../../app/(studio)/projects/_port/fixture.ts";

// AN ACCEPTED REVISION REACHES FRAMES WITHOUT LOSING WORK (tiger C3b). Frames reads the adopted
// candidate THROUGH the accepted version (lib/script/effective). Rewrite B3 (0:14) and retime B5
// (0:40 -> 0:44) under the same candidate and accept: Frames sees its source moved; a frames
// receipt priced before the accept answers stale; a rederive gives B3's unit the new line and
// keeps its plate, which now reads stale; B5's unit keeps its id, its plate and its layer's
// coordinates exactly; and a second rederive writes nothing. Both sides, the same outcome.

const NOW = Date.parse("2026-11-09T09:00:00Z");
const OP = { kind: "operator", id: "op" } as const;
const RENDER: ScriptRender = withBeatIds(TARIFF_RENDERS[0]!);
const RID = RENDER.id;
const NEW_LINE = "An exemption ended. Under eight hundred dollars a parcel skipped the duty and the paperwork, and then it did not.";

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const board = (v: PartView): FramesBoard => {
  if (v.kind !== "frames" || v.data.face === "takes") throw new Error(`not a frames board: ${v.kind}`);
  return v.data;
};

function revision(): Version {
  const beats = RENDER.beats.map((b) => (b.at === "0:14" ? { ...b, text: NEW_LINE } : b.at === "0:40" ? { ...b, at: "0:44" } : b));
  return { ...BASELINE, id: "v2", label: "Version 2", basedOn: "baseline", createdAt: NOW, engine: "model", beats: { [RID]: beats } };
}

const byBeat = (v: PartView, beatId: string): UnitView => {
  const u = board(v).units.find((x) => x.id === `${RID}:${beatId}:1`);
  if (u === undefined) throw new Error(`no unit for ${beatId}`);
  return u;
};
const element = (u: UnitView) => u.layers.find((l) => l.layer === "element");

/** What both sides must show, given a port-shaped set of verbs. */
async function walk(io: {
  readonly load: () => Promise<PartView>;
  readonly frames: (op: PartOp) => Promise<Result<PartView>>;
  readonly accept: () => Promise<void>;
  readonly receipt: (target: string) => Promise<string>;
  readonly confirm: (token: string, target: string) => Promise<string>;
}) {
  // Manual work on B5: its element moved by hand.
  const b5First = byBeat(await io.load(), "b5");
  const el = element(b5First);
  if (el === undefined) throw new Error("B5 has no element");
  must(await io.frames({ op: "move-layer", unitId: b5First.id, layer: "element", layerId: el.id, x: 41.5, y: 17.5 }));
  const before = await io.load();
  const b3Before = byBeat(before, "b3");
  const b5Before = byBeat(before, "b5");
  expect(b3Before.plate.state).toBe("ready");
  expect(b3Before.plate.stale).toBe(false);
  expect(board(before).sourceMoved).toBe(false);
  const token = await io.receipt(b3Before.id);

  await io.accept();
  const moved = await io.load();
  expect(board(moved).sourceMoved).toBe(true);
  // Priced against the chain before the accept: stale at its confirm.
  expect(await io.confirm(token, b3Before.id)).toBe("stale");

  const after = must(await io.frames({ op: "rederive" }));
  const b3 = byBeat(after, "b3");
  const b5 = byBeat(after, "b5");
  expect(board(after).sourceMoved).toBe(false);
  expect(b3.line).toBe(NEW_LINE);
  expect(b3.plate.url).toBe(b3Before.plate.url);
  expect(b3.plate.stale).toBe(true);
  expect(b5.at).toBe("0:44");
  expect(b5.plate).toEqual(b5Before.plate);
  expect(b5.layers).toEqual(b5Before.layers);
  expect(element(b5)).toMatchObject({ x: 41.5, y: 17.5, by: "human" });
  // Nothing else moved: every other unit's plate is the plate it had.
  for (const u of board(after).units.filter((x) => x.id !== b3.id)) expect(u.plate).toEqual(board(before).units.find((x) => x.id === u.id)?.plate);

  const again = await io.frames({ op: "rederive" });
  expect(again.ok ? "wrote" : again.error.message).toBe("rederive: changes nothing");
  expect((await io.load()).rev).toBe(after.rev);
}

/* ── the fixture side ─────────────────────────────────────────────────────── */

describe("fixture: the quiet tariff's accepted revision reaches Frames", () => {
  const P = "the-quiet-tariff";
  beforeEach(() => {
    resetProduce(NOW);
    resetParts();
  });
  it("carries the work, stales the rewritten line, and prices fresh", async () => {
    const load = async () => must(loadPart(P, "frames", NOW));
    const frames = async (op: PartOp): Promise<Result<PartView>> => {
      const r = opPart(P, "frames", (await load()).rev, op, NOW);
      return r.ok ? ok(r.value.kind === "applied" ? r.value.view : r.value.current) : r;
    };
    // The tariff's plates were culled at the gate: render them (dry), as the operator would.
    const r = must(actReceipt(P, "frames", "render-plates", NOW));
    must(confirmAct(P, "frames", "render-plates", r.token, NOW));
    await walk({
      load,
      frames,
      accept: async () => {
        const rec = globalThis.__gtPartFixture?.script.get(P) as Rec<ScriptRec> | undefined;
        if (rec === undefined) throw new Error("no script record");
        write(rec, { ...rec.data, staged: revision() }, { label: "recalibrate", by: "job:test", kind: "job", at: NOW });
        const v = must(loadPart(P, "script", NOW));
        const a = must(opPart(P, "script", v.rev, { op: "accept", versionId: "v2" }, NOW));
        if (a.kind !== "applied") throw new Error("conflict");
      },
      receipt: async (target) => must(actReceipt(P, "frames", "render-plate", NOW, target)).token,
      confirm: async (token, target) => must(confirmAct(P, "frames", "render-plate", token, NOW, target)).kind,
    });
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
const PLATE = { sha256: "b".repeat(64), bytes: 7, mime: "image/png" };

function real(render: ScriptRender = RENDER): { store: Store; port: ReturnType<typeof makeRealPart> } {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-reach-"));
  dirs.push(dir);
  const k = must(openKernel(path.join(dir, "k.sqlite")));
  kernels.push(k);
  const store = k.store;
  must(compose(store, { recipe: "film/short-educational-video" }, OP, { id: "p1" }));
  const src = tariffSource();
  const land = (partId: string, next: (cur: ReadonlyMap<string, Readonly<Record<string, unknown>>>) => Record<string, unknown>) =>
    must(writePart(store, { projectId: "p1", partId, baseRev: "current", act: "land", op: {}, label: "land", by: { kind: "machine", id: "job:test" }, next: (s) => ok(next(s.records)) }));
  land("p1/research", () => ({ "research-notebook": { topic: "t", notebook: src.notebook, engine: null, followUps: [], revisions: [], source: { kind: src.kind, conclusions: src.conclusions, dimensions: src.dimensions, tags: src.tags, digest: src.digest } }, "research-scope": { scope: {}, confirmed: {}, digest: src.digest } }));
  land("p1/script", () => ({ "script-versions": { notes: [], accepted: [], candidates: [render], engine: null }, "script-adopted": { renderId: RID } }));
  // A render landed every plate (a job's write: what the producer's landing stamps).
  const units = unitsFromRender(explainerRender(render), render).map((u) => ({ ...u, plate: { state: "ready", blob: PLATE, subject: "s", renderedSubject: "s", renderedLine: u.line, model: "m" } }));
  land("p1/frames", () => ({ frames: { units, renderId: RID, sourceDigest: chainDigest(RID, render.beats) } }));
  return { store, port: makeRealPart({ store: () => ok(store), now: () => NOW, gates: { store: () => ok(store), blobs: () => blobStore(path.join(dir, "blobs")), now: () => NOW } }) };
}

describe("real: the same revision over the kernel", () => {
  it("carries the work, stales the rewritten line, and prices fresh", async () => {
    const { store, port } = real();
    const load = async () => must(await port.loadPart({ projectId: "p1", key: "frames" }));
    const frames = async (op: PartOp): Promise<Result<PartView>> => {
      const r = await port.opPart({ projectId: "p1", key: "frames", baseRev: (await load()).rev, op });
      return r.ok ? ok(r.value.kind === "applied" ? r.value.view : r.value.current) : r;
    };
    await walk({
      load,
      frames,
      accept: async () => {
        must(writePart(store, { projectId: "p1", partId: "p1/script", baseRev: "current", act: "land", op: {}, label: "recalibrate", by: { kind: "machine", id: "job:test2" }, next: (s) => ok({ "script-versions": { ...(s.records.get("script-versions") ?? {}), staged: revision() } }) }));
        const v = must(await port.loadPart({ projectId: "p1", key: "script" }));
        const a = must(await port.opPart({ projectId: "p1", key: "script", baseRev: v.rev, op: { op: "accept", versionId: "v2" } }));
        if (a.kind !== "applied") throw new Error("conflict");
      },
      receipt: async (target) => must(await port.actReceipt({ projectId: "p1", key: "frames", act: "render-plate", target })).token,
      confirm: async (token, target) => must(await port.act({ projectId: "p1", key: "frames", act: "render-plate", token, target })).kind,
    });
  });
});

describe("real: a legacy chain, named by timecode", () => {
  it("does not carry work onto a timecode whose line changed: the plate is held as an alternative", async () => {
    const legacy = TARIFF_RENDERS[0]!;
    const { store, port } = real(legacy);
    const beats = legacy.beats.map((b) => (b.at === "0:14" ? { ...b, text: NEW_LINE } : b));
    must(writePart(store, { projectId: "p1", partId: "p1/script", baseRev: "current", act: "land", op: {}, label: "recalibrate", by: { kind: "machine", id: "job:test2" }, next: (s) => ok({ "script-versions": { ...(s.records.get("script-versions") ?? {}), staged: { ...revision(), beats: { [RID]: beats } } } }) }));
    const v = must(await port.loadPart({ projectId: "p1", key: "script" }));
    must(await port.opPart({ projectId: "p1", key: "script", baseRev: v.rev, op: { op: "accept", versionId: "v2" } }));
    const f = must(await port.loadPart({ projectId: "p1", key: "frames" }));
    const r = must(await port.opPart({ projectId: "p1", key: "frames", baseRev: f.rev, op: { op: "rederive" } }));
    if (r.kind !== "applied") throw new Error("conflict");
    const u = board(r.view).units.find((x) => x.id === `${RID}:0:14:1`);
    expect(u?.line).toBe(NEW_LINE);
    expect(u?.plate.state).toBe("empty");
    expect(u?.alts.map((a) => a.id)).toEqual([`${RID}:0:14:1~held0`]);
    // The unchanged neighbours keep their plates.
    expect(board(r.view).units.find((x) => x.id === `${RID}:0:00:1`)?.plate.state).toBe("ready");
  });
});
