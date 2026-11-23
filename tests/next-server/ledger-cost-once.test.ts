// A DOLLAR IS COUNTED ONCE ON THE LEDGER (kernel-store-and-events, cost-metering): one priced job
// step leaves its dollar on several events - the job's step-done, the kernel meter's booking, and
// (in a live run) the v1 imaging router's own period row projected as `spend.book`. The header's sum
// sums the kernel meter's booking alone, so it equals what the job spent. The engines are stubs and
// the v1 half is a snapshot of the row the router books; the store is a temp file.

import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ok, type Result } from "@gt/domain/errors";
import { blobStore, type BlobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";
import type { Store } from "@gt/kernel/store";
import { get } from "@gt/kernel/job";
import { zeroCounters } from "@gt/kernel/spend/v1Port";

import { framesProducer, framesUnits, type ImagingEngines } from "../../lib/producers/frames.ts";
import { driveStep, launchPartAct, partActReceipt } from "../../lib/producers/research.ts";
import { parseParams } from "../../app/(studio)/ledger/_ledger/filter.ts";
import { readPage } from "../../app/(studio)/ledger/_ledger/read.ts";
import { costOf, isEcho } from "../../app/(studio)/ledger/_ledger/vocab.ts";
import { syncV1, v1Ctx } from "../../lib/ledger/v1/sync.ts";
import { projectSpend } from "../../lib/ledger/v1/sources/spend.ts";
import type { GeneratedImages } from "../../lib/imaging/types.ts";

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
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const unit = (id: string) => ({
  id, sourceId: "r1", beatRef: { at: "0:00" }, ordinal: 1, ofBeat: 1, startS: 0, holdS: 5, kind: "beat", beatKind: "hook", title: `beat ${id}`, line: "a line",
  plate: { subject: `a quiet field, ${id}`, state: "empty" },
  clip: { status: "not-started", motion: "" }, elements: [], texts: [],
});

async function universe(id: string): Promise<{ store: Store; blobs: BlobStore }> {
  const dir = mkdtempSync(path.join(tmpdir(), "gt-spend-basis-"));
  dirs.push(dir);
  const k = must(openKernel(path.join(dir, "k.sqlite")));
  open.push(k);
  must(compose(k.store, { recipe: "film/short-educational-video" }, OP, { id }));
  must(writePart(k.store, { projectId: id, partId: `${id}/frames`, baseRev: "current", act: "land", op: { seed: true }, label: "seed", by: { kind: "machine", id: "test" }, next: () => ok({ frames: { units: [unit("u1")], renderId: "r1" } }) }));
  return { store: k.store, blobs: blobStore(path.join(dir, "blobs")) };
}

const ref = (id: string) => ({ projectId: id, partId: `${id}/frames`, act: "render-plates" });

async function pricedStep(id: string): Promise<{ store: Store; jobUsd: number }> {
  const u = await universe(id);
  const eng: ImagingEngines = {
    generate: async () => ({ images: [{ base64: PIXEL, mime: "image/png" }], provenance: { provider: "google", model: "m", modelBasis: "requested", durationMs: 1, costUsd: 0.04, costBasis: "estimated" } as GeneratedImages["provenance"] }),
    recognize: async () => {
      throw new Error("not asked");
    },
  };
  const r = must(partActReceipt(u.store, ref(id), framesUnits, { mode: "live", now: NOW }));
  const l = must(launchPartAct(u.store, ref(id), framesUnits, { mode: "live", now: NOW, token: r.token, actor: OP, dryOnly: false }));
  if (l.kind !== "launched") throw new Error("stale");
  must(await driveStep((lane, hooks) => framesProducer(lane, hooks, eng, () => u.blobs), u.store, l.jobId, { dryOnly: false }));
  return { store: u.store, jobUsd: must(get(u.store, l.jobId as never)).job.spend.usd };
}

const pageOf = (s: Store) => must(readPage(s, parseParams({}))).events;

describe("one priced job step, counted on the Ledger header", () => {
  it("the kernel's events alone carry the dollar twice; the header reads the meter's booking, once", async () => {
    const { store, jobUsd } = await pricedStep("lc1");
    const events = pageOf(store);
    const priced = events.filter((e) => e.cost !== undefined).map((e) => e.type).sort();
    // The measurement: step-done and the meter's booking each hold the one dollar.
    expect(priced).toEqual(["job.step-done", "spend.booked"]);
    expect(jobUsd).toBe(0.04);
    expect(costOf(events).total).toBe(0.08);
    expect(costOf(events.filter((e) => !isEcho(e))).total).toBe(jobUsd);
  });

  it("the v1 router's own period row for the same call (a third echo in a live run) is not summed", async () => {
    const { store, jobUsd } = await pricedStep("lc2");
    const row = { at: NOW, amount: 0.04, outcome: "served" as const, basis: "estimate", axes: { provider: "google", project: "lc2" } };
    const snapshot = { classes: [{ cls: "imaging-usd" as const, unit: "usd" as const, rows: [row], holds: [], counters: zeroCounters() }], skipped: [] };
    const synced = must(await syncV1(store, [{ id: "spend", read: async () => ok(snapshot), project: projectSpend }], v1Ctx(new Date(NOW))));
    expect(synced.failed).toBe(0);
    const events = pageOf(store);
    expect(events.filter((e) => e.cost !== undefined).map((e) => e.type).sort()).toEqual(["job.step-done", "spend.book", "spend.booked"]);
    expect(costOf(events).total).toBeCloseTo(0.12, 9);
    expect(costOf(events.filter((e) => !isEcho(e))).total).toBe(jobUsd);
  });

  it("a dry job's would-call carries an estimate and no spend: it is not summed", () => {
    expect(isEcho({ type: "dryrun.would-call" })).toBe(true);
    expect(isEcho({ type: "receipt.settled" })).toBe(false);
    expect(isEcho({ type: "spend.settled" })).toBe(false);
    expect(isEcho({})).toBe(false);
  });
});

describe("a receipt is the only record of what its call cost", () => {
  it("the receipt scopes are the two Suno ones, and neither books a spend class", () => {
    const callers = ["lib/sound/suno/listen.ts", "lib/sound/suno/pull.ts"];
    const hits: string[] = [];
    const walk = (d: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (/\.(ts|tsx|mts)$/.test(e.name) && readFileSync(f, "utf8").includes("claimReceipt(")) hits.push(path.relative(process.cwd(), f).split(path.sep).join("/"));
      }
    };
    for (const d of ["lib", "app", "workers", "pipeline"]) walk(path.join(process.cwd(), d));
    expect(hits.sort()).toEqual(callers);
    for (const f of callers) expect(readFileSync(path.join(process.cwd(), f), "utf8")).not.toMatch(/spend\/(ledger|meter)|meter\.(paid|book)|book\(/);
  });
});
