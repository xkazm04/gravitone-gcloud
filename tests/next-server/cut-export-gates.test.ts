// EXPORT ROWS CARRY THEIR OWN GATES (cut-and-export, direction 9).
//
// A render measured its loudness (and, for the animatic, its acceptance), what it could not reach,
// what it drew, and the length it delivered; the producer kept only `unreachable`. Now the landed
// record carries all of it, the export row reads it back, and the ad's loudness finish check reads
// the newest render instead of a hard-coded null. Real side, a temp store, fake engines: nothing here
// spawns ffmpeg or prices anything.

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-cut-gates-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "k.sqlite");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { rmSync } from "node:fs";
import path from "node:path";

import type { BlobRef } from "@gt/domain/blob";
import { ok, type Result } from "@gt/domain/errors";
import type { AdFinishData, TimelineData } from "@gt/domain/partView";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { readPart, writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";

import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import type { AdRenderReceipt } from "../../lib/adRender.ts";
import type { CutDocument } from "../../lib/cut/cutDocument.ts";
import type { CutExportResult } from "../../lib/cutExport.ts";
import { cutProducer, cutUnits, type CutEngines } from "../../lib/producers/cut.ts";
import { blobRootOf, driveStep, launchPartAct, partActReceipt } from "../../lib/producers/research.ts";

const OP = { kind: "operator", id: "op" } as const;
const NOW = Date.parse("2026-11-22T09:00:00Z");
let kernel: Kernel | undefined;
afterAll(() => {
  kernel?.close();
  rmSync(ROOT, { recursive: true, force: true });
});
function store(): Store {
  if (kernel === undefined) {
    const k = openKernel(path.join(ROOT, "k.sqlite"));
    if (!k.ok) throw k.error;
    kernel = k.value;
  }
  return kernel.store;
}
function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const unit = (id: string, startS: number, holdS: number, blob: BlobRef) => ({ id, sourceId: "r", beatRef: { at: `0:${String(startS).padStart(2, "0")}`, beatId: id }, ordinal: 1, ofBeat: 1, startS, holdS, kind: "shot", beatKind: "hook", title: id, line: "", plate: { state: "ready", blob }, clip: { status: "not-started", motion: "" }, elements: [], texts: [] });
function land(projectId: string, part: string, recs: Record<string, unknown>): void {
  must(writePart(store(), { projectId, partId: `${projectId}/${part}`, baseRev: "current", act: "land", op: { seed: part }, label: "seed", by: { kind: "machine", id: "seed" }, next: () => ok(recs) }));
}
const ref = (projectId: string, act: string, target?: string) => ({ projectId, partId: `${projectId}/cut`, act, ...(target === undefined ? {} : { target }) });
async function run(projectId: string, act: string, o: { target?: string; live?: boolean; engines?: Partial<CutEngines> } = {}) {
  const mode = o.live === true ? "live" : "dry";
  const r = must(partActReceipt(store(), ref(projectId, act, o.target), cutUnits, { mode, now: NOW }));
  const l = must(launchPartAct(store(), ref(projectId, act, o.target), cutUnits, { mode, now: NOW, token: r.token, actor: OP, dryOnly: false }));
  if (l.kind !== "launched") throw new Error("stale");
  return must(await driveStep((lane, h) => cutProducer(lane, h, o.engines), store(), l.jobId, { dryOnly: o.live !== true }));
}
const recOf = (projectId: string, key: string) => must(readPart(store(), { projectId, partId: `${projectId}/cut` })).records.get(key) ?? {};
const port = () => makeRealPart({ store: () => ok(store()), now: () => NOW, gates: { store: () => ok(store()), blobs: () => blobStore(path.join(ROOT, "blobs")), now: () => NOW } });

const LOUD = { integratedLufs: -14.2, truePeakDb: -1.3, acceptance: { profile: "youtube", verdict: "pass", reasons: [] } } as const;
const exportCut = (over: Partial<CutExportResult>) => async (doc: CutDocument): Promise<{ result: CutExportResult; bytes: Uint8Array }> => ({
  result: { id: "11111111-2222-3333-4444-555555555501", encoder: "libx264", width: 1920, height: 1080, fps: 25, durationS: doc.totalS, measuredS: doc.totalS, drawn: "plates", unreachable: [], narration: { lines: 2, ducked: true }, loudness: null, sidecar: { projectId: "g1", kind: "cut-animatic", document: "x", totalS: doc.totalS, finish: [], gaps: { picture: 0, audio: 0 } }, wallMs: 1, sizeBytes: 3, ...over },
  bytes: new Uint8Array([0, 0, 1]),
});

describe("the animatic export", () => {
  it("lands loudness, unreachable, drawn and both lengths; the export row reads them back", async () => {
    must(compose(store(), { recipe: "film/trailer" }, OP, { id: "g1" }));
    const blob = must(await blobStore(blobRootOf(store())).put(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]), "image/png"));
    land("g1", "frames", { frames: { units: [unit("u1", 0, 10, blob)], renderId: "r" } });
    const unreachable = [{ takeId: "st_gone", why: "take gone from the store", detail: "no such take" }];
    expect((await run("g1", "export-animatic", { live: true, engines: { exportCut: exportCut({ loudness: LOUD, unreachable, measuredS: 7.2 }) } })).outcome).toBe("done");
    const stored = (recOf("g1", "cut")["exports"] as Record<string, unknown>[])[0];
    expect(stored).toMatchObject({ drawn: "plates", plannedS: 10, measuredS: 7.2, loudness: { integratedLufs: -14.2, truePeakDb: -1.3, acceptance: { verdict: "pass" } }, unreachable });
    const cut = must(await port().loadPart({ projectId: "g1", key: "cut" }));
    const e = (cut.data as TimelineData).exports[0];
    expect(e).toMatchObject({ drawn: "plates", plannedS: 10, measuredS: 7.2, loudness: { integratedLufs: -14.2, truePeakDb: -1.3, verdict: "pass", reasons: [] }, unreachable: ["st_gone: take gone from the store"] });
  });

  it("a failing acceptance carries its reasons verbatim", async () => {
    const reasons = ["loudness -20.1 LUFS outside -15..-13"];
    await run("g1", "export-animatic", { live: true, engines: { exportCut: exportCut({ id: "11111111-2222-3333-4444-555555555502", loudness: { ...LOUD, integratedLufs: -20.1, acceptance: { profile: "youtube", verdict: "fail", reasons } } }) } });
    const exports = (must(await port().loadPart({ projectId: "g1", key: "cut" })).data as TimelineData).exports;
    expect(exports[1]?.loudness).toMatchObject({ verdict: "fail", reasons });
  });

  it("a dry export measured nothing and carries none of it; an older export without the fields reads as absent", async () => {
    must(compose(store(), { recipe: "film/trailer" }, OP, { id: "g2" }));
    const blob = must(await blobStore(blobRootOf(store())).put(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 5, 6, 7, 8]), "image/png"));
    land("g2", "frames", { frames: { units: [unit("u1", 0, 10, blob)], renderId: "r" } });
    await run("g2", "export-animatic");
    const stored = (recOf("g2", "cut")["exports"] as Record<string, unknown>[])[0] ?? {};
    for (const k of ["loudness", "drawn", "plannedS", "measuredS"]) expect(stored).not.toHaveProperty(k);
    const e = (must(await port().loadPart({ projectId: "g2", key: "cut" })).data as TimelineData).exports[0] ?? {};
    for (const k of ["loudness", "drawn", "plannedS", "measuredS"]) expect(e).not.toHaveProperty(k);
  });
});

describe("the ad render", () => {
  const scenario = { id: "sc-1", title: "Rain loses", logline: "the storm gives up", shots: [{ id: "sh-1", durationS: 5, image: "a rider", motion: "push in", super: null, parts: ["hook"], link: null, brandCue: true }], musicMood: "dry snare", endCard: { cta: "Pack one today", line: null } };
  const receipt = (over: Partial<AdRenderReceipt>): AdRenderReceipt => ({ exportId: "22222222-3333-4444-5555-666666666601", projectId: "a1", aspect: "9:16", status: "done", error: null, durationS: 6.9, createdAt: 1, finishedAt: 2, loudness: { integratedLufs: -14.3, truePeakDb: -1.2 }, width: 1080, height: 1920, encoder: "libx264", hasAudio: true, ...over });
  const adFinish = async () => must(await port().loadPart({ projectId: "a1", key: "cut" })).data as AdFinishData;
  const loudnessCheck = (d: AdFinishData) => d.checks.find((c) => c.id === "loudness");

  it("lands the receipt's loudness and both lengths; the loudness check is measured after a render", async () => {
    must(compose(store(), { recipe: "film/ad-social-15" }, OP, { id: "a1" }));
    land("a1", "script", { "ads-scenarios": { ideaId: "idea-1", options: [scenario], pickedId: "sc-1" } });
    land("a1", "frames", { "ads-shots": { scenarioId: "sc-1", shots: { "sh-1": { imageTakes: [], adoptedImage: null, clips: [{ id: "clip-1", clipId: "clip-1", durationS: 5 }], adoptedClip: "clip-1" } } } });
    expect(loudnessCheck(await adFinish())).toMatchObject({ verdict: "unmeasured", value: "—" });
    const renderAd: CutEngines["renderAd"] = async () => ({ receipt: receipt({}), bytes: new Uint8Array([0, 0, 1]) });
    expect((await run("a1", "render-aspect", { target: "9:16", live: true, engines: { renderAd } })).outcome).toBe("done");
    const row = (recOf("a1", "ads-finish")["exports"] as Record<string, unknown>[])[0];
    expect(row).toMatchObject({ aspect: "9:16", measuredS: 6.9, hasAudio: true, loudness: { integratedLufs: -14.3, truePeakDb: -1.2 } });
    expect(row?.["plannedS"]).toBeCloseTo(7, 5); // one 5 s shot (trim) + the 2 s end card
    const d = await adFinish();
    expect(loudnessCheck(d)).toMatchObject({ verdict: "pass", value: "-14.3 LUFS" });
    expect(d.aspects.find((a) => a.aspect === "9:16")?.export).toMatchObject({ measuredS: 6.9, loudness: { integratedLufs: -14.3, truePeakDb: -1.2, verdict: "pass" } });
  });

  it("a render outside the target fails the check and its row says so", async () => {
    const renderAd: CutEngines["renderAd"] = async () => ({ receipt: receipt({ exportId: "22222222-3333-4444-5555-666666666602", loudness: { integratedLufs: -19.4, truePeakDb: -3 } }), bytes: new Uint8Array([0, 0, 1]) });
    await run("a1", "render-aspect", { target: "9:16", live: true, engines: { renderAd } });
    const d = await adFinish();
    expect(loudnessCheck(d)).toMatchObject({ verdict: "fail" });
    expect(d.aspects.find((a) => a.aspect === "9:16")?.export?.loudness).toMatchObject({ verdict: "fail", reasons: ["loudness -19.4 LUFS outside -15..-13"] });
  });
});
