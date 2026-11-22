import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ok, type Result } from "@gt/domain/errors";
import type { FramesBoard, PartOp, PartOpResult, PartView } from "@gt/domain/partView";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { readPart, writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";

import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import type { ServerPart } from "../../app/(studio)/projects/[id]/_part/port.ts";
import { loadPart, opPart, partRec, resetParts, undoPart } from "../../app/(studio)/projects/[id]/_part/fixture.ts";
import { actReceipt, confirmAct } from "../../app/(studio)/projects/[id]/_part/fixtureActs.ts";
import { diffPart, restorePart, revertPart } from "../../app/(studio)/projects/[id]/_part/fixtureTrail.ts";
import type { UnitRec } from "../../app/(studio)/projects/[id]/_part/fixtureFrames.ts";
import { groupIds, groupsOf, restoreGroups } from "../../app/(studio)/projects/[id]/_part/framesGroups.ts";

// ONE GENERATED PLATE RESTORED WHILE LATER WORK STAYS (tiger L2), on BOTH sides: a Frames landing's
// changes come as plate and layer groups; restoring one puts it back as ONE op at a rev and leaves
// every other unit byte-identical; ⌫ re-applies it; a group a person moved since is refused with
// them named while the landing's other groups stay restorable; a gate's cull is not reversed here;
// a stale rev and a diff write nothing.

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

const NOW = Date.parse("2026-10-16T09:00:00Z");
type Port = Pick<ServerPart, "loadPart" | "opPart" | "undoPart" | "diffPart" | "restorePart" | "actReceipt" | "act">;
type Side = { readonly name: string; readonly at: { projectId: string; key: string }; readonly port: Port; readonly unit: (id: string) => string; readonly gate: () => Promise<number> };

const seedUnit = (id: string, at: string) => ({ id, sourceId: "r1", beatRef: { at }, ordinal: 1, ofBeat: 1, startS: 0, holdS: 5, kind: "beat", beatKind: "hook", title: id, line: "a line", plate: { subject: `a wide field, ${id}`, state: "empty" }, clip: { status: "not-started", motion: "" }, elements: [], texts: [] });

function real(): Side {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-restore-"));
  dirs.push(dir);
  const k = openKernel(path.join(dir, "k.sqlite"));
  if (!k.ok) throw k.error;
  open.push(k.value);
  const store = k.value.store;
  const c = compose(store, { recipe: "film/short-educational-video" }, { kind: "operator", id: "op" }, { id: "rs" });
  if (!c.ok) throw c.error;
  const s = writePart(store, { projectId: "rs", partId: "rs/frames", baseRev: "current", act: "land", op: { seed: true }, label: "seed", by: { kind: "machine", id: "seed" }, next: () => ok({ frames: { units: [seedUnit("u1", "0:00"), seedUnit("u2", "0:05")], renderId: "r1" } }) });
  if (!s.ok) throw s.error;
  const port = makeRealPart({ store: () => ok(store), now: () => NOW, actWaitMs: 60_000, gates: { store: () => ok(store), blobs: () => blobStore(path.join(dir, "blobs")), now: () => NOW } });
  const frames = () => {
    const r = readPart(store, { projectId: "rs", partId: "rs/frames" });
    if (!r.ok) throw r.error;
    return r.value.records.get("frames") as { units: { id: string; plate: object }[] };
  };
  const gate = async (): Promise<number> => {
    const f = frames();
    const w = writePart(store, { projectId: "rs", partId: "rs/frames", baseRev: "current", act: "land", op: { gate: "pkt:step:g" }, label: "gate pkt:step:g", by: { kind: "machine", id: "board" }, next: () => ok({ frames: { ...f, units: f.units.map((u) => ({ ...u, plate: { ...u.plate, state: "empty", rejected: { packetId: "pkt:step:g", at: "" } } })) } }) });
    if (!w.ok) throw w.error;
    return w.value.kind === "applied" ? w.value.n : 0;
  };
  return { name: "real", at: { projectId: "rs", key: "frames" }, port, unit: (id) => JSON.stringify(frames().units.find((u) => u.id === id)), gate };
}

function fixture(): Side {
  const at = { projectId: "glass-harbor-cinematic", key: "frames" };
  const port: Port = {
    loadPart: (i) => loadPart(i.projectId, i.key, NOW),
    opPart: (i) => opPart(i.projectId, i.key, i.baseRev, i.op, NOW),
    undoPart: (i) => undoPart(i.projectId, i.key, i.baseRev, NOW),
    diffPart: (i) => diffPart(i.projectId, i.key, i.n, NOW, i.against),
    restorePart: (i) => restorePart(i.projectId, i.key, i.baseRev, i.n, i.groups, NOW),
    actReceipt: (i) => actReceipt(i.projectId, i.key, i.act, NOW, i.target),
    act: (i) => confirmAct(i.projectId, i.key, i.act, i.token, NOW, i.target),
  };
  const rec = () => {
    const p = partRec(at.projectId, at.key, NOW);
    if (!p.ok) throw p.error;
    return p.value.rec.data as { units: { id: string }[] | null };
  };
  // The fixture's cull is the seeded world's (the tariff's failed frames job): reached through its own project.
  return { name: "fixture", at, port, unit: (id) => JSON.stringify(rec().units?.find((u) => u.id === id)), gate: async () => 0 };
}

async function must<T>(p: Result<T> | Promise<Result<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
async function applied(p: Result<PartOpResult> | Promise<Result<PartOpResult>>): Promise<PartView> {
  const o = await must(p);
  if (o.kind !== "applied") throw new Error("expected applied, got conflict");
  return o.view;
}
const board = (v: PartView): FramesBoard => {
  if (v.kind !== "frames" || v.data.face === "takes") throw new Error(`not a frames board: ${v.kind}`);
  return v.data;
};
const plateOf = (v: PartView, id: string) => board(v).units.find((u) => u.id === id)?.plate.state;

describe.each([
  ["real", real],
  ["fixture", fixture],
] as const)("restore one plate of a landing - %s side", (_n, make) => {
  it("restores u1's plate alone, keeps u2's later edit byte-identical, ⌫ re-applies it; a moved group is refused by name while the rest restore", async () => {
    const { at, port, unit } = make();
    const v0 = await must(port.loadPart(at));
    const [u1, u2] = board(v0).units.map((u) => u.id);
    if (u1 === undefined || u2 === undefined) throw new Error("two units");
    const receipt = await must(port.actReceipt({ ...at, act: "render-plates" }));
    await must(port.act({ ...at, act: "render-plates", token: receipt.token }));
    const v1 = await must(port.loadPart(at));
    const land = v1.history.find((l) => l.act === "land" && l.by.includes("render-plates"));
    if (land === undefined) throw new Error("no landing");
    const later = await applied(port.opPart({ ...at, baseRev: v1.rev, op: { op: "add-text", unitId: u2, role: "caption" } as PartOp }));

    const d = await must(port.diffPart({ ...at, n: land.n }));
    expect(await must(port.loadPart(at))).toMatchObject({ rev: later.rev });
    expect(d.groups?.find((g) => g.id === `plate:${u1}`)).toMatchObject({ kind: "plate", state: "restorable" });
    expect(d.groups?.find((g) => g.id === `plate:${u2}`)).toMatchObject({ state: "restorable" });

    const u2Before = unit(u2);
    const restored = await applied(port.restorePart({ ...at, baseRev: later.rev, n: land.n, groups: [`plate:${u1}`] }));
    expect(plateOf(restored, u1)).toBe("empty");
    expect(plateOf(restored, u2)).toBe("ready");
    expect(unit(u2)).toBe(u2Before);
    expect(restored.ops[0]?.label).toBe(`restore plate ${u1} from #${land.n}`);
    const again = await applied(port.undoPart({ ...at, baseRev: restored.rev }));
    expect(plateOf(again, u1)).toBe("ready");
    expect(unit(u2)).toBe(u2Before);

    const edited = await applied(port.opPart({ ...at, baseRev: again.rev, op: { op: "set-subject", unitId: u1, subject: "one bar, fallen" } }));
    const label = edited.ops[0]?.label ?? "";
    const d2 = await must(port.diffPart({ ...at, n: land.n }));
    expect(d2.groups?.find((g) => g.id === `plate:${u1}`)).toMatchObject({ state: "moved", by: `operator: ${label}` });
    const blocked = await port.restorePart({ ...at, baseRev: edited.rev, n: land.n, groups: [`plate:${u1}`] });
    expect(blocked.ok ? "" : blocked.error.code).toBe("conflict");
    expect(blocked.ok ? "" : blocked.error.message).toContain(`was rewritten by operator: ${label}`);
    const stale = await must(port.restorePart({ ...at, baseRev: again.rev, n: land.n, groups: [`plate:${u2}`] }));
    expect(stale.kind).toBe("conflict");
    expect(plateOf(await must(port.loadPart(at)), u2)).toBe("ready");
    const other = await applied(port.restorePart({ ...at, baseRev: edited.rev, n: land.n, groups: [`plate:${u2}`] }));
    expect(plateOf(other, u2)).toBe("empty");
  });
});

describe("a Board cull is not reversed by a restore", () => {
  it("real: refused for the gate's landing", async () => {
    const side = real();
    const n = await side.gate();
    const v = await must(side.port.loadPart(side.at));
    const r = await side.port.restorePart({ ...side.at, baseRev: v.rev, n, groups: ["plate:u1"] });
    expect(r.ok ? "" : r.error.code).toBe("refused");
  });

  it("fixture: refused for the tariff's culled landing", async () => {
    const at = { projectId: "the-quiet-tariff", key: "frames" };
    const v = await must(loadPart(at.projectId, at.key, NOW));
    const cull = v.history.find((l) => l.gate);
    const r = restorePart(at.projectId, at.key, v.rev, cull?.n ?? 0, [`plate:${board(v).units[0]?.id ?? ""}`], NOW);
    expect(r.ok ? "" : r.error.code).toBe("refused");
    // A whole revert of it is refused too (C1's rule), and no record moved.
    const whole = revertPart(at.projectId, at.key, v.rev, cull?.n ?? 0, NOW);
    expect(whole.ok ? "" : whole.error.code).toBe("refused");
    expect((await must(loadPart(at.projectId, at.key, NOW))).rev).toBe(v.rev);
  });
});

describe("a whole layer is one group", () => {
  it("a layer the landing added is restored away, its unit's plate and other layers kept; a moved one names its writer", () => {
    const t = (id: string, value: string) => ({ id, role: "caption", value, x: 8, y: 12, by: "model" });
    const u = (texts: object[], state = "empty"): UnitRec => ({ ...seedUnit("u1", "0:00"), plate: { subject: "s", state }, texts }) as unknown as UnitRec;
    const before = { units: [u([t("t1", "a")])], alts: {} };
    const after = { units: [u([t("t1", "a"), t("t2", "b")], "ready")], alts: {} };
    expect(groupIds(before, after)).toEqual(["plate:u1", "layer:u1:text:t2"]);
    const groups = groupsOf(before, after, after, []);
    const r = restoreGroups(before, groups, after, ["layer:u1:text:t2"], "render");
    expect(r.ok ? r.value.units[0] : null).toMatchObject({ plate: { state: "ready" }, texts: [{ id: "t1" }] });
    const moved = { units: [u([t("t1", "a"), t("t2", "c")], "ready")], alts: {} };
    const g2 = groupsOf(before, after, moved, [{ who: "operator: text t2", snap: moved }]);
    expect(g2.find((g) => g.id === "layer:u1:text:t2")).toMatchObject({ state: "moved", by: "operator: text t2" });
    expect(g2.find((g) => g.id === "plate:u1")).toMatchObject({ state: "restorable" });
  });
});
