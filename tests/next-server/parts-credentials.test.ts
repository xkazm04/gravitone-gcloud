// EVERY CUT SHIPS WITH CREDENTIALS (tiger L1). On the fixture trailer and explainer, and on a temp
// kernel store driven through the real cut producer (DRY_ONLY), the credentials compiled with a cut:
//   (1) hold one segment per picture and audio segment of the compiled EDL;
//   (2) count the unsourced figures the Frames tally counts;
//   (3) mark a dry plate dry, and read `dry` as the headline mode;
//   (4) carry a seeded accept-over-gate with its waivers by name;
//   (5) re-export byte-identical for an unchanged cut; a subject edit moves them (its op is on the
//       frames log) and not the EDL (a plate's subject is not in it); a text edit moves both;
//   (6) say `synthetic` exactly when a picture segment's plate is a vendor's.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-credentials-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "k.sqlite");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  process.env["GRAVITONE_PRODUCE_SIDE"] = "fixture";
  return dir;
});

import { rmSync } from "node:fs";
import path from "node:path";

import type { BlobRef } from "@gt/domain/blob";
import { ok, type Result } from "@gt/domain/errors";
import type { CredentialsView, FramesBoard, PartOp, PartView, TimelineData } from "@gt/domain/partView";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { readPart, writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";

import { compileCredentials } from "../../lib/cut/credentials.ts";
import type { CutDocument } from "../../lib/cut/cutDocument.ts";
import { cutProducer, cutUnits } from "../../lib/producers/cut.ts";
import { blobRootOf, driveStep, launchPartAct, partActReceipt } from "../../lib/producers/research.ts";
import { BASELINE, type Version } from "../../lib/script/versions.ts";
import { partRec, resetParts } from "../../app/(studio)/projects/[id]/_part/fixture.ts";
import { actReceipt, confirmAct } from "../../app/(studio)/projects/[id]/_part/fixtureActs.ts";
import { documentOf, derivedOf } from "../../app/(studio)/projects/[id]/_part/fixtureCut.ts";
import { write, type Rec } from "../../app/(studio)/projects/[id]/_part/fixtureLog.ts";
import type { ScriptRec } from "../../app/(studio)/projects/[id]/_part/fixtureScript.ts";
import { serverPart } from "../../app/(studio)/projects/[id]/_part/port.ts";
import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import { resetProduce } from "../../app/(studio)/projects/_port/fixture.ts";
import { opOf, registryFaults } from "../../app/_server/mcp/registry.ts";

const NOW = Date.parse("2026-11-22T09:00:00Z");
const TRAILER = "glass-harbor-trailer";
const EXPLAINER = "provider-routing-explainer";
const OP = { kind: "operator", id: "op" } as const;
const WAIVED = [{ renderId: "r-1", rule: "traceability", subject: "4.2" }];

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const timeline = (v: PartView): TimelineData => {
  if (v.kind !== "cut" || v.data.face !== "timeline") throw new Error("not the cut timeline");
  return v.data;
};
const credsOf = (v: PartView): CredentialsView => {
  const c = timeline(v).credentials;
  if (c === undefined) throw new Error("no credentials on the cut");
  return c;
};
const board = (v: PartView): FramesBoard => {
  if (v.kind !== "frames" || v.data.face === "takes") throw new Error("not a frames board");
  return v.data;
};

/* ── the fixture side ─────────────────────────────────────────────────────── */

describe("fixture: credentials on the trailer and the explainer", () => {
  beforeEach(() => {
    resetProduce(NOW);
    resetParts();
  });
  const part = serverPart();
  const load = async (p: string, key: string) => must(await part.loadPart({ projectId: p, key }));
  const op = async (p: string, key: string, o: PartOp) => {
    const r = must(await part.opPart({ projectId: p, key, baseRev: (await load(p, key)).rev, op: o }));
    if (r.kind !== "applied") throw new Error("conflict");
    return r.view;
  };
  const docOf = (p: string): CutDocument => {
    const { ctx } = must(partRec(p, "cut", NOW));
    return documentOf(ctx, derivedOf(ctx), ctx.rec("cut").offsets);
  };

  it("(1)(2)(3)(6) segments tile picture and audio; unsourced is the Frames tally; dry plates read dry; no vendor plate, not synthetic", async () => {
    // One figure nobody bound, so the unsourced count is not a vacuous zero.
    const frames = board(await load(TRAILER, "frames"));
    const unit = frames.units.find((u) => u.plate.state === "ready");
    if (unit === undefined) throw new Error("no ready plate on the trailer");
    await op(TRAILER, "frames", { op: "add-text", unitId: unit.id, role: "figure" });
    const tally = board(await load(TRAILER, "frames")).tally;
    const cut = await load(TRAILER, "cut");
    const c = credsOf(cut).credentials;
    const doc = docOf(TRAILER);
    expect(c.segments).toHaveLength(doc.picture.length + doc.audio.length);
    expect(c.document).toBe(timeline(cut).docHash);
    expect(tally.unsourced).toBeGreaterThan(0);
    expect(c.headline.unsourced).toBe(tally.unsourced);
    const stills = c.segments.filter((g) => g.lane === "picture" && g.kind === "still");
    expect(stills.length).toBeGreaterThan(0);
    for (const g of stills) expect(g).toMatchObject({ dry: true, maker: { kind: "dry" } });
    expect(c.headline.mode).toBe("dry");
    expect(c.headline.synthetic).toBe(false);
    expect(c.checks).toContainEqual({ id: "assembled-review", verdict: "unmeasured" });
    console.log(`[L1] fixture trailer: ${c.segments.length} segments = ${doc.picture.length} picture + ${doc.audio.length} audio; unsourced ${c.headline.unsourced} = tally ${tally.unsourced}; mode ${c.headline.mode}; synthetic ${c.headline.synthetic}`);

    // The explainer drawn and one line recorded, dry: its cards and its take hold no bytes on this
    // side, so the EDL compiles them as gaps and the credentials name nothing as made.
    const act = (key: string, a: Parameters<typeof actReceipt>[2], target?: string) => must(confirmAct(EXPLAINER, key, a, must(actReceipt(EXPLAINER, key, a, NOW, target)).token, NOW, target));
    act("article", "write-article");
    act("strips", "draw-strips");
    const voice = await load(EXPLAINER, "voice");
    const line = voice.kind === "voice" ? voice.data.lines[0]?.id : undefined;
    if (line === undefined) throw new Error("no voice line");
    act("voice", "record-line", line);
    const e = credsOf(await load(EXPLAINER, "cut")).credentials;
    const ed = docOf(EXPLAINER);
    expect(ed.picture.length).toBeGreaterThan(0);
    expect(e.segments).toHaveLength(ed.picture.length + ed.audio.length);
    expect(e.headline).toMatchObject({ unsourced: 0, figures: { sourced: 0, total: 0 }, synthetic: false, mode: "none", standIns: 0 });
    expect(e.segments.filter((g) => g.lane === "picture").every((g) => g.part === "strips" && g.kind === "gap")).toBe(true);
    console.log(`[L1] fixture explainer: ${e.segments.length} segments = ${ed.picture.length} picture + ${ed.audio.length} audio; mode ${e.headline.mode}`);
  });

  it("the MCP read answers the lane's credentials, refuses a part that is not a cut, and the registry holds", async () => {
    const spec = opOf("edit", "credentials");
    if (spec === undefined) throw new Error("no edit.credentials op");
    const ctx = { agent: { who: "t" }, deps: { part: async () => part } } as unknown as Parameters<typeof spec.run>[1];
    const r = must(await spec.run(spec.input.parse({ projectId: TRAILER, key: "cut" }), ctx));
    expect(r["digest"]).toBe(credsOf(await load(TRAILER, "cut")).digest);
    expect(r["view"]).toBe(`/projects/${TRAILER}/cut`);
    const no = await spec.run({ projectId: TRAILER, key: "frames" }, ctx);
    expect(no.ok ? "" : no.error.message).toBe("frames is a frames part, not a cut");
    expect(registryFaults()).toEqual([]);
  });

  it("(4) a seeded accept-over-gate appears with its named waivers", async () => {
    await load(TRAILER, "script");
    const rec = globalThis.__gtPartFixture?.script.get(TRAILER) as Rec<ScriptRec> | undefined;
    if (rec === undefined) throw new Error("no script record");
    const v9: Version = { ...BASELINE, id: "v9", label: "Version 9", basedOn: "baseline", createdAt: NOW, override: { at: NOW, violations: 1, blocking: ["r-1"], enforced: 0.5, waived: WAIVED } };
    write(rec, { ...rec.data, accepted: [...rec.data.accepted, v9] }, { label: "accept over gate", by: "operator", kind: "op", at: NOW });
    const c = credsOf(await load(TRAILER, "cut")).credentials;
    expect(c.actions).toContainEqual({ part: "script", act: "accept-over-gate", label: "Version 9", at: new Date(NOW).toISOString(), blocking: ["r-1"], waived: WAIVED });
    expect(c.headline.waivers).toBe(1);
  });

  it("(5) an unchanged re-export is byte-identical; one subject edit moves the credentials", async () => {
    const exportOnce = async () => {
      const r = must(actReceipt(TRAILER, "cut", "export-animatic", NOW));
      must(confirmAct(TRAILER, "cut", "export-animatic", r.token, NOW));
      return timeline(await load(TRAILER, "cut"));
    };
    const first = await exportOnce();
    const second = await exportOnce();
    // The trailer's seeded cut job landed an export before these two.
    const [a, b] = second.exports.slice(-2);
    expect(a?.credentials).toBeDefined();
    expect(b?.credentials).toBe(a?.credentials);
    expect(JSON.stringify(second.credentials)).toBe(JSON.stringify(first.credentials));
    // A subject edit is a decision on the frames log, so the credentials move; the EDL does not,
    // because a plate's subject is not in it - the pixels are, unchanged until a re-render.
    const unit = board(await load(TRAILER, "frames")).units.find((u) => u.plate.state === "ready");
    if (unit === undefined) throw new Error("no ready unit");
    await op(TRAILER, "frames", { op: "set-subject", unitId: unit.id, subject: "a harbour at dawn, one crane" });
    const third = await exportOnce();
    expect(third.exports.at(-1)?.credentials).not.toBe(a?.credentials);
    expect(third.docHash).toBe(first.docHash);
    // An edit to what the picture shows moves both.
    const added = board(await op(TRAILER, "frames", { op: "add-text", unitId: unit.id, role: "figure" })).units.find((u) => u.id === unit.id)?.layers.filter((l) => l.layer === "text").at(-1);
    if (added === undefined) throw new Error("no text added");
    await op(TRAILER, "frames", { op: "set-text", unitId: unit.id, textId: added.id, value: "4.2%" });
    const fourth = await exportOnce();
    expect(fourth.docHash).not.toBe(third.docHash);
    expect(fourth.exports.at(-1)?.credentials).not.toBe(third.exports.at(-1)?.credentials);
    console.log(`[L1] fixture re-export: ${a?.credentials} = ${b?.credentials}; set-subject -> creds ${third.exports.at(-1)?.credentials}, doc ${first.docHash} = ${third.docHash}; set-text -> creds ${fourth.exports.at(-1)?.credentials}, doc ${fourth.docHash}`);
  });
});

/* ── the real side ────────────────────────────────────────────────────────── */

let kernel: Kernel | undefined;
afterAll(() => {
  kernel?.close();
  rmSync(ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});
function store(): Store {
  if (kernel === undefined) kernel = must(openKernel(path.join(ROOT, "k.sqlite")));
  return kernel.store;
}
async function plateBlob(n: number): Promise<BlobRef> {
  return must(await blobStore(blobRootOf(store())).put(new Uint8Array([0x89, 0x50, 0x4e, 0x47, n]), "image/png"));
}
const unitOf = (id: string, startS: number, plate: Record<string, unknown>, texts: unknown[] = []) => ({ id, sourceId: "r", beatRef: { at: `0:${String(startS).padStart(2, "0")}`, beatId: id }, ordinal: 1, ofBeat: 1, startS, holdS: 5, kind: "shot", beatKind: "hook", title: id, line: "", plate: { state: "ready", subject: id, renderedSubject: id, ...plate }, clip: { status: "not-started", motion: "" }, elements: [], texts });
function land(projectId: string, part: string, recs: Record<string, unknown>): void {
  must(writePart(store(), { projectId, partId: `${projectId}/${part}`, baseRev: "current", act: "land", op: { seed: part }, label: "seed", by: { kind: "machine", id: `job:seed:${part}` }, next: () => ok(recs) }));
}
async function exportCut(projectId: string): Promise<{ digest: string; blob: BlobRef; document: string; bytes: string }> {
  const ref = { projectId, partId: `${projectId}/cut`, act: "export-animatic" };
  const r = must(partActReceipt(store(), ref, cutUnits, { mode: "dry", now: NOW }));
  const l = must(launchPartAct(store(), ref, cutUnits, { mode: "dry", now: NOW, token: r.token, actor: OP, dryOnly: true }));
  if (l.kind !== "launched") throw new Error("stale");
  const report = must(await driveStep((lane, h) => cutProducer(lane, h), store(), l.jobId, { dryOnly: true }));
  expect(report.outcome).toBe("done");
  const exports = must(readPart(store(), { projectId, partId: `${projectId}/cut` })).records.get("cut")?.["exports"] as { credentials: { digest: string; blob: BlobRef }; document: string }[];
  const last = exports.at(-1);
  if (last === undefined) throw new Error("no export");
  const bytes = must(await blobStore(blobRootOf(store())).read(last.credentials.blob));
  return { ...last.credentials, document: last.document, bytes: new TextDecoder().decode(bytes) };
}
const port = () => makeRealPart({ store: () => ok(store()), now: () => NOW, gates: { store: () => ok(store()), blobs: () => blobStore(path.join(ROOT, "blobs")), now: () => NOW } });

describe("real: the cut producer stores credentials beside the mp4", () => {
  it("(1)(3)(5)(6) a dry cut re-exports byte-identical; a subject edit moves them; a vendor plate is synthetic", async () => {
    must(compose(store(), { recipe: "film/trailer" }, OP, { id: "cr1" }));
    const blob = await plateBlob(1);
    const dry = { blob, model: "dry stand-in" };
    land("cr1", "frames", { frames: { units: [unitOf("u1", 0, dry, [{ id: "t1", role: "figure", value: "1.3bn", x: 6, y: 60 }]), unitOf("u2", 5, dry)], renderId: "r" } });
    const a = await exportCut("cr1");
    const b = await exportCut("cr1");
    expect(b.bytes).toBe(a.bytes);
    expect(b.digest).toBe(a.digest);
    const c = JSON.parse(a.bytes) as ReturnType<typeof compileCredentials>;
    expect(c.document).toBe(a.document);
    expect(c.segments.filter((g) => g.lane === "picture")).toHaveLength(2);
    expect(c.headline).toMatchObject({ synthetic: false, mode: "dry", standIns: 2, unsourced: 1, figures: { sourced: 0, total: 1 } });
    expect(a.bytes.includes("data:")).toBe(false);

    const view = must(await port().loadPart({ projectId: "cr1", key: "cut" }));
    const lane = credsOf(view).credentials;
    expect(lane.segments).toHaveLength(timeline(view).scenes.length + timeline(view).clips.filter((x) => x.track !== "video").length);
    expect(lane.headline).toMatchObject({ synthetic: false, mode: "dry", unsourced: 1 });
    const frames = board(must(await port().loadPart({ projectId: "cr1", key: "frames" })));
    expect(lane.headline.unsourced).toBe(frames.tally.unsourced);

    const fv = must(await port().loadPart({ projectId: "cr1", key: "frames" }));
    must(await port().opPart({ projectId: "cr1", key: "frames", baseRev: fv.rev, op: { op: "set-subject", unitId: "u1", subject: "a crane at dawn" } }));
    const d = await exportCut("cr1");
    expect(d.digest).not.toBe(a.digest);
    expect(d.document).toBe(a.document);
    const fv2 = must(await port().loadPart({ projectId: "cr1", key: "frames" }));
    must(await port().opPart({ projectId: "cr1", key: "frames", baseRev: fv2.rev, op: { op: "set-text", unitId: "u1", textId: "t1", value: "1.4bn" } }));
    const e = await exportCut("cr1");
    expect(e.document).not.toBe(d.document);
    expect(e.digest).not.toBe(d.digest);
    console.log(`[L1] real re-export: ${a.digest} = ${b.digest}, doc ${a.document} = ${b.document}; set-subject -> creds ${d.digest}, doc ${d.document}; set-text -> creds ${e.digest}, doc ${e.document}`);

    must(compose(store(), { recipe: "film/trailer" }, OP, { id: "cr2" }));
    land("cr2", "frames", { frames: { units: [unitOf("u1", 0, dry), unitOf("u2", 5, { blob: await plateBlob(2), model: "flux-pro", costUsd: 0.04 })], renderId: "r" } });
    const v = JSON.parse((await exportCut("cr2")).bytes) as ReturnType<typeof compileCredentials>;
    expect(v.headline).toMatchObject({ synthetic: true, mode: "mixed", standIns: 1 });
    expect(v.segments.find((g) => g.ref === "u2")?.maker).toMatchObject({ kind: "vendor", model: "flux-pro", usd: 0.04 });
  });

  it("(4)(6) a seeded accept-over-gate on the real script, and an unrecorded plate is unmeasured, not unsynthetic", async () => {
    must(compose(store(), { recipe: "film/trailer" }, OP, { id: "cr3" }));
    land("cr3", "frames", { frames: { units: [unitOf("u1", 0, { blob: await plateBlob(3) })], renderId: "r" } });
    land("cr3", "script", { "script-versions": { notes: [], accepted: [{ id: "v2", label: "Version 2", basedOn: "baseline", override: { at: NOW, violations: 1, blocking: ["r-1"], enforced: 0.5, waived: WAIVED } }], candidates: [], engine: null } });
    const c = credsOf(must(await port().loadPart({ projectId: "cr3", key: "cut" }))).credentials;
    expect(c.actions).toContainEqual({ part: "script", act: "accept-over-gate", label: "Version 2", at: new Date(NOW).toISOString(), blocking: ["r-1"], waived: WAIVED });
    expect(c.headline).toMatchObject({ synthetic: false, unrecorded: 1, waivers: 1 });
    expect(c.checks).toContainEqual({ id: "synthetic", verdict: "unmeasured", value: "1 unrecorded" });
    // The seeding landings are on the log, each with its job's id, in the plan's part order.
    expect(c.actions.filter((x) => x.act === "land").map((x) => `${x.part}:${x.by}`)).toEqual(["script:job:seed:script", "frames:job:seed:frames"]);
  });
});
