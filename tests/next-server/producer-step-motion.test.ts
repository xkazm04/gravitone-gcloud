// THE MOTION PART ACTS AS KERNEL JOBS (Phase 4 wave C, L37): direction reads the plate from the
// blob store by its content address (v1 posted it as base64), both recognize passes are declared
// calls, a decline lands as the work's own sentence and moves the verdict, a clip lands as a blob;
// the Wan option runs dry end to end and refuses LIVE with its sentence.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ok, type Result } from "@gt/domain/errors";
import { blobStore, type BlobStore } from "@gt/kernel/blob";
import { get } from "@gt/kernel/job";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { readPart, writePart } from "@gt/kernel/parts/driver";
import { PRESETS } from "@gt/catalog/presets";
import { draftFromV1Theme, importV1ThemeIn } from "@gt/kernel/styles/v1theme";
import { compileStyleBlock } from "../../lib/stylePrompt.ts";
import { compose, setPart } from "@gt/kernel/records/write";
import { modelOptions } from "@gt/kernel/records/options";
import { closeProcessKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";

import { LIVE_MOTION, motionProducer, motionUnits, type MotionEngines } from "../../lib/producers/motion.ts";
import { driveStep, launchPartAct, partActReceipt } from "../../lib/producers/research.ts";
import { partVerdict } from "../../lib/parts/verdict.ts";
import type { Recognition } from "../../lib/imaging/types.ts";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
let open: Kernel[] = [];
afterEach(() => {
  for (const k of open) k.close();
  open = [];
});
const OP = { kind: "operator", id: "op" } as const;
const NOW = Date.parse("2026-10-16T09:00:00Z");
const must = <T,>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
};
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

async function universe(id: string, motions: readonly string[], styleId?: string): Promise<{ store: Store; blobs: BlobStore }> {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-step-motion-"));
  dirs.push(dir);
  const k = openKernel(path.join(dir, "k.sqlite"));
  if (!k.ok) throw k.error;
  open.push(k.value);
  const store = k.value.store;
  const blobs = blobStore(path.join(dir, "blobs"));
  const blob = must(await blobs.put(new Uint8Array(PIXEL), "image/png"));
  must(compose(store, { recipe: "film/short-educational-video", ...(styleId === undefined ? {} : { styleId }) }, OP, { id }));
  const units = motions.map((m, i) => ({ id: `u${i + 1}`, sourceId: "r1", beatRef: { at: `0:0${i}` }, ordinal: 1, ofBeat: 1, startS: i * 5, holdS: 5, kind: "beat", beatKind: "hook", title: "t", line: "l", plate: { state: "ready", blob, subject: "a quiet plate", renderedSubject: "a quiet plate" }, clip: { status: "not-started", motion: m }, elements: [], texts: [] }));
  must(writePart(store, { projectId: id, partId: `${id}/frames`, baseRev: "current", act: "land", op: { seed: true }, label: "seed", by: { kind: "machine", id: "test" }, next: () => ok({ frames: { units, renderId: "r1" } }) }));
  return { store, blobs };
}

async function act(store: Store, id: string, a: string, o: { target?: string; live?: boolean } = {}): Promise<string> {
  const ref = { projectId: id, partId: `${id}/motion`, act: a, ...(o.target === undefined ? {} : { target: o.target }) };
  const mode = o.live === true ? "live" : "dry";
  const r = must(partActReceipt(store, ref, motionUnits, { mode, now: NOW }));
  const l = must(launchPartAct(store, ref, motionUnits, { mode, now: NOW, token: r.token, actor: OP, dryOnly: o.live !== true }));
  if (l.kind !== "launched") throw new Error("stale");
  return l.jobId;
}

const records = (store: Store, id: string) => must(readPart(store, { projectId: id, partId: `${id}/motion` })).records;
const verdict = (store: Store, id: string) => partVerdict("motion", { projectId: id, title: id, discipline: "educational", targetS: null, plansVoice: false, records: records(store, id) });

describe("direct motion", () => {
  it("dry: two declared recognize passes per plate, a proposal landed against the plate's digest", async () => {
    const { store, blobs } = await universe("m1", ["", ""]);
    const run = must(await driveStep((lane, hooks) => motionProducer(lane, hooks, LIVE_MOTION, blobs), store, await act(store, "m1", "direct-motion"), { dryOnly: true }));
    expect(run.outcome).toBe("done");
    expect(run.wouldCalls?.map((w) => w.model)).toEqual(["recognize", "recognize", "recognize", "recognize"]);
    const by = (records(store, "m1").get("motion-direction") as { byFrame: Record<string, { outcome: { kind: string; motion?: string }; plate: string }> }).byFrame;
    expect(by["u1"]).toMatchObject({ outcome: { kind: "proposed", motion: expect.stringContaining("drifting shape") } });
    expect(by["u1"]?.plate).toMatch(/^[0-9a-f]{64}$/);
  });

  it("live: a plate with nothing separable is DECLINED with the work's sentence, one pass bought, and the verdict counts it", async () => {
    const { store, blobs } = await universe("m2", [""]);
    let passes = 0;
    const eng: MotionEngines = {
      ...LIVE_MOTION,
      recognize: async (): Promise<Recognition> => {
        passes++;
        return { text: "{}", json: { scene: "fog", elements: [], grounded: false }, provenance: { provider: "google", model: "fake-read", modelBasis: "requested", durationMs: 1, costUsd: 0.001, costBasis: "vendor-reported" } } as Recognition;
      },
    };
    const run = must(await driveStep((lane, hooks) => motionProducer(lane, hooks, eng, blobs), store, await act(store, "m2", "direct-motion", { target: "u1", live: true }), { dryOnly: false }));
    expect(run.outcome).toBe("done");
    expect(passes).toBe(1);
    const by = (records(store, "m2").get("motion-direction") as { byFrame: Record<string, { outcome: { kind: string; reason?: string } }> }).byFrame;
    expect(by["u1"]?.outcome).toMatchObject({ kind: "declined", reason: "no separable element: nothing in the plate can move on its own" });
    expect(verdict(store, "m2")).toMatchObject({ state: "ready", codes: [{ code: "motion-directed", text: "0 moving · 1 declined of 1" }] });
  });
});

describe("render clip", () => {
  it("dry on the Wan option: the clip lands as a blob on its unit", async () => {
    const { store, blobs } = await universe("m3", ["the shape eases right"]);
    must(await driveStep((lane, hooks) => motionProducer(lane, hooks, LIVE_MOTION, blobs), store, await act(store, "m3", "render-clip", { target: "u1" }), { dryOnly: true }));
    const fr = records(store, "m3").get("frames") as { units: { clip: Record<string, unknown> }[] };
    expect(fr.units[0]?.clip).toMatchObject({ status: "rendered", motion: "the shape eases right", blob: { mime: "video/mp4" } });
  });

  it("LIVE on the Wan option is refused with its sentence, and nothing lands", async () => {
    const { store, blobs } = await universe("m4", ["the shape eases right"]);
    const jobId = await act(store, "m4", "render-clip", { target: "u1", live: true });
    const run = must(await driveStep((lane, hooks) => motionProducer(lane, hooks, LIVE_MOTION, blobs), store, jobId, { dryOnly: false }));
    expect(run.outcome).toBe("failed");
    expect(must(get(store, jobId as never)).job.error?.message).toBe("no app path renders a Wan i2v clip from a plate yet (pipeline/video/render_preset_clips.py renders presets only)");
    const fr = records(store, "m4").get("frames") as { units: { clip: Record<string, unknown> }[] };
    expect(fr.units[0]?.clip["blob"]).toBeUndefined();
  });

  it("a clip for a plate with no accepted motion is refused on the receipt", async () => {
    const { store } = await universe("m5", [""]);
    const r = partActReceipt(store, { projectId: "m5", partId: "m5/motion", act: "render-clip", target: "u1" }, motionUnits, { mode: "dry", now: NOW });
    expect(r.ok ? "" : r.error.message).toBe("u1 has no accepted motion");
  });
});

describe("a part job reads the blobs of the store it runs on", () => {
  it("no injected blob store, the process store another: direction reads the plate the job's store holds", async () => {
    const { store } = await universe("m6", ["", ""]);
    const other = path.join(mkdtempSync(path.join(tmpdir(), "gt-step-motion-proc-")), "proc.sqlite");
    dirs.push(path.dirname(other));
    vi.stubEnv("GRAVITONE_STORE_PATH", other);
    try {
      const run = must(await driveStep((lane, hooks) => motionProducer(lane, hooks), store, await act(store, "m6", "direct-motion"), { dryOnly: true }));
      expect(run.outcome).toBe("done");
      expect(Object.keys((records(store, "m6").get("motion-direction") as { byFrame: Record<string, unknown> }).byFrame)).toEqual(["u1", "u2"]);
    } finally {
      closeProcessKernel();
      vi.unstubAllEnvs();
    }
  });
});

// A clip's price is the price table's figure unless the vendor billed it: the meter books the basis
// the engine names, and a call that names none must not read as money the vendor reported.
describe("a clip books the basis its vendor record carries", () => {
  async function clipJob(id: string, costBasis: "estimated" | "vendor-reported"): Promise<number> {
    const { store, blobs } = await universe(id, ["the shape eases right"]);
    // The strips option rides a cloud lane: Wan (the default) is the GPU's and refuses LIVE.
    const strips = modelOptions("motion", "2026-10-16").find((o) => o.key.includes("strips"));
    if (strips === undefined) throw new Error("no strips option");
    const rev = (must(store.read((r) => r.all("SELECT rev FROM projects WHERE id = ?", id))) as { rev: number }[])[0]?.rev ?? 1;
    must(setPart(store, { id, baseRev: rev, partId: `${id}/motion`, patch: { option: strips.key } }, OP));
    const eng: MotionEngines = { ...LIVE_MOTION, leonardoClip: async () => ({ bytes: new Uint8Array(600), mime: "video/mp4", model: "hailuo-03", costUsd: 0.4, costBasis }) };
    const jobId = await act(store, id, "render-clip", { target: "u1", live: true });
    const run = must(await driveStep((lane, hooks) => motionProducer(lane, hooks, eng, blobs), store, jobId, { dryOnly: false }));
    expect(run.outcome).toBe("done");
    const job = must(get(store, jobId as never)).job;
    expect(job.spend.usd).toBeCloseTo(0.4, 6);
    return job.spend.basis === "estimate" ? 1 : job.spend.basis === "reported" ? 2 : 0;
  }
  it("the v1 clip record's estimate books as an estimate", async () => {
    expect(await clipJob("m7", "estimated")).toBe(1);
  });
  it("a vendor-reported figure books as reported", async () => {
    expect(await clipJob("m8", "vendor-reported")).toBe(2);
  });
});

// The clip is drawn under the project's look the way a still is: the part facts' look, compiled.
describe("a clip's request carries the project's look", () => {
  const BLOCK = PRESETS[1]?.block;
  async function sent(id: string, styleId: string | undefined): Promise<string | undefined> {
    const { store, blobs } = await universe(id, ["the shape eases right"], styleId);
    if (styleId !== undefined) {
      const d = must(draftFromV1Theme({ id: "th-ink", name: "Ink Harbor", origin: "preset", presetId: PRESETS[1]?.id ?? "x", block: BLOCK, elements: [], createdAt: 1, updatedAt: 2, proofs: [] }, () => ({ sha256: "0".repeat(64), bytes: 1, mime: "image/png" })));
      must(store.tx((t) => importV1ThemeIn(t, d, OP)));
    }
    const strips = modelOptions("motion", "2026-10-16").find((o) => o.key.includes("strips"));
    if (strips === undefined) throw new Error("no strips option");
    const rev = (must(store.read((r) => r.all("SELECT rev FROM projects WHERE id = ?", id))))[0]?.["rev"];
    must(setPart(store, { id, baseRev: Number(rev), partId: `${id}/motion`, patch: { option: strips.key } }, OP));
    let style: string | undefined;
    const eng: MotionEngines = { ...LIVE_MOTION, leonardoClip: async (req) => { style = req.style; return { bytes: new Uint8Array(600), mime: "video/mp4", model: "hailuo-03", costUsd: 0.4, costBasis: "estimated" }; } };
    const run = must(await driveStep((lane, hooks) => motionProducer(lane, hooks, eng, blobs), store, await act(store, id, "render-clip", { target: "u1", live: true }), { dryOnly: false }));
    expect(run.outcome).toBe("done");
    return style;
  }
  it("a project bound to a style sends its compiled block", async () => {
    if (BLOCK === undefined) throw new Error("no preset");
    expect(await sent("m9", "v1-theme:th-ink")).toBe(compileStyleBlock(BLOCK));
  });
  it("a project with no look sends no style: the default stand-in is nobody's look", async () => {
    expect(await sent("m10", undefined)).toBeUndefined();
  });
});
