// AN ESTIMATE NEVER BOOKS AS REAL MONEY (spend-and-pricing, cost-metering): a producer's paid call
// is booked on the job with the basis its vendor figure came with - a table-priced image (Google's
// `costBasis: "estimated"`) lands as `estimate`, a vendor-reported cost as `vendor`. The engines
// are stubs; no vendor is ever called, and the store is a temp file.

import { mkdtempSync, rmSync } from "node:fs";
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

import { framesProducer, framesUnits, type ImagingEngines } from "../../lib/producers/frames.ts";
import { driveStep, launchPartAct, partActReceipt } from "../../lib/producers/research.ts";
import type { CostBasis, GeneratedImages } from "../../lib/imaging/types.ts";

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

function engine(provider: string, costUsd: number, costBasis: CostBasis): ImagingEngines {
  return {
    generate: async () => ({ images: [{ base64: PIXEL, mime: "image/png" }], provenance: { provider, model: "fake-image", modelBasis: "requested", durationMs: 1, costUsd, costBasis } as GeneratedImages["provenance"] }),
    recognize: async () => {
      throw new Error("not asked");
    },
  };
}

async function spendRows(id: string, eng: ImagingEngines): Promise<{ usd: unknown; basis: unknown }[]> {
  const u = await universe(id);
  const r = must(partActReceipt(u.store, ref(id), framesUnits, { mode: "live", now: NOW }));
  const l = must(launchPartAct(u.store, ref(id), framesUnits, { mode: "live", now: NOW, token: r.token, actor: OP, dryOnly: false }));
  if (l.kind !== "launched") throw new Error("stale");
  const run = must(await driveStep((lane, hooks) => framesProducer(lane, hooks, eng, () => u.blobs), u.store, l.jobId, { dryOnly: false }));
  expect(run.outcome).toBe("done");
  return must(u.store.read((x) => x.all("SELECT usd, basis FROM spend_rows ORDER BY seq").map((y) => ({ usd: y["usd"], basis: y["basis"] }))));
}

describe("a producer's paid call books the basis its figure came with", () => {
  it("a table-priced image (costBasis estimated) books as an estimate, never as real money", async () => {
    expect(await spendRows("sb1", engine("google", 0.04, "estimated"))).toEqual([{ usd: 0.04, basis: "estimate" }]);
  });

  it("a vendor-reported cost books as the vendor's", async () => {
    expect(await spendRows("sb2", engine("leonardo", 0.02, "vendor-reported"))).toEqual([{ usd: 0.02, basis: "vendor" }]);
  });
});
