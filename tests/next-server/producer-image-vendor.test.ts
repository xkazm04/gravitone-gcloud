// THE VENDOR THE RECEIPT PRICED IS THE VENDOR CALLED (vendor-routing-and-calibration): a frames
// part's image call is pinned to its option's provider, and after a re-route that moved the part's
// option the next call names the new vendor. An option the imaging router does not know is a clear
// error, never the dev plan order. The engines are stubs that record the request; no vendor is called.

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
import { launchProject, planReceipt } from "@gt/kernel/records/launch";
import { moveRouteIn } from "@gt/kernel/records/reroute";
import { readProject } from "@gt/kernel/records/read";
import type { RouteOutcome } from "@gt/kernel/router/types";
import type { Store } from "@gt/kernel/store";

import { framesProducer, framesUnits, type ImagingEngines } from "../../lib/producers/frames.ts";
import { driveStep, launchPartAct, partActReceipt } from "../../lib/producers/research.ts";
import { orderFor } from "../../lib/imaging/router.ts";
import { imagingVendorOf } from "../../lib/producers/imageVendor.ts";
import type { GenerateRequest, GeneratedImages } from "../../lib/imaging/types.ts";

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

function recorder(): { eng: ImagingEngines; asked: GenerateRequest[] } {
  const asked: GenerateRequest[] = [];
  return {
    asked,
    eng: {
      generate: async (req) => {
        asked.push(req);
        return { images: [{ base64: PIXEL, mime: "image/png" }], provenance: { provider: req.pin ?? "google", model: "fake-image", modelBasis: "requested", durationMs: 1, costUsd: 0.04, costBasis: "estimated" } as GeneratedImages["provenance"] };
      },
      recognize: async () => {
        throw new Error("not asked");
      },
    },
  };
}

const routed = (provider: string): RouteOutcome => ({
  kind: "routed",
  planKey: "generate",
  chain: [provider],
  choice: { provider, model: "m", lane: "cloud.google", transport: "cloud", rung: "preferred", quote: { usd: 0.04, basis: "estimated", note: "table rate" }, seconds: 1 },
  trail: [],
});

const framesOf = (s: Store, id: string) => {
  const p = must(readProject(s, id, { now: NOW })).parts.find((x) => x.id === `${id}/frames`);
  if (p === undefined || !("options" in p)) throw new Error(`${id}/frames is not an operator part`);
  return p;
};
const chosenOf = (s: Store, id: string): string => framesOf(s, id).chosen;
const vendorOfKey = (key: string): string => key.split("/")[1] ?? "";

async function launch(u: { store: Store }, id: string): Promise<string> {
  const r = must(partActReceipt(u.store, ref(id), framesUnits, { mode: "live", now: NOW }));
  const l = must(launchPartAct(u.store, ref(id), framesUnits, { mode: "live", now: NOW, token: r.token, actor: OP, dryOnly: false }));
  if (l.kind !== "launched") throw new Error("stale");
  return l.jobId;
}
const drive = async (u: { store: Store; blobs: BlobStore }, jobId: string, eng: ImagingEngines): Promise<void> => {
  const run = must(await driveStep((lane, hooks) => framesProducer(lane, hooks, eng, () => u.blobs), u.store, jobId, { dryOnly: false }));
  expect(run.outcome).toBe("done");
};

describe("a routed part's image call names its option's vendor", () => {
  it("the call is pinned to the provider of the option the receipt priced", async () => {
    const u = await universe("iv1");
    const { eng, asked } = recorder();
    await drive(u, await launch(u, "iv1"), eng);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.pin).toBe(vendorOfKey(chosenOf(u.store, "iv1")));
    expect(asked[0]?.prefer).toBeUndefined();
  });

  it("after a re-route moved the part's option, the next call names the new vendor", async () => {
    const u = await universe("iv2");
    const first = chosenOf(u.store, "iv2");
    const receipt = must(planReceipt(u.store, "iv2", { mode: "live" }, { now: NOW }));
    must(launchProject(u.store, { id: "iv2", baseRev: 1, token: receipt.token, mode: "live" }, OP, { now: NOW, dryOnly: false }));
    const target = ["google", "leonardo"].find((v) => v !== vendorOfKey(first)) ?? "google";
    const key = framesOf(u.store, "iv2").options.find((o) => o.provider === target)?.key;
    if (key === undefined) throw new Error(`no ${target} option on frames`);
    must(u.store.tx((t) => moveRouteIn(t, { jobId: "job:part:iv2/frames", key, now: NOW, judge: () => routed(target) }, OP)));
    expect(chosenOf(u.store, "iv2")).toBe(key);
    const { eng, asked } = recorder();
    await drive(u, await launch(u, "iv2"), eng);
    expect(asked.map((r) => r.pin)).toEqual([target]);
  });
});

describe("the kernel's provider ids map to the imaging router's explicitly", () => {
  it("each image option's provider is a known vendor", () => {
    for (const p of ["codex", "google", "leonardo", "agy", "leonardo-studio"]) expect(imagingVendorOf({ key: `frames/${p}/m`, provider: p })).toBe(p);
  });

  it("an option the router does not know is a clear error, not a default", () => {
    expect(() => imagingVendorOf({ key: "frames/midjourney/v7", provider: "midjourney" })).toThrow(/frames\/midjourney\/v7 names midjourney, which the imaging router does not know/);
  });
});

describe("a pin is a chain of one", () => {
  it("names its vendor alone, where prefer keeps the rest of the plan behind it", () => {
    expect(orderFor("generate", { pin: "leonardo" }, "dev")).toEqual(["leonardo"]);
    expect(orderFor("generate", { prefer: "leonardo" }, "dev")).toContain("agy");
    expect(orderFor("generate", { pin: "google", avoid: "google" }, "dev")).toEqual(["agy", "leonardo"]);
  });
});
