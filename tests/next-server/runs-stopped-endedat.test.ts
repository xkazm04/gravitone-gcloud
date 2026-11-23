// A job stopped at its money ceiling ends with `job.stopped` while its state reads `failed`. The
// Runs read (projects/_port/realRead.ts timesOf) knew the endings of its own copy of the list; a
// stop was not among them and the job had no end time. Over a real temp kernel: the stopped job's
// end is the moment it stopped. (The scheduler places a failed job as stuck and ignores the end;
// the read must still carry it.)

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { blobStore } from "@gt/kernel/blob";
import { liveEffects } from "@gt/kernel/effects";
import type { Producer } from "@gt/kernel/job-core";
import { enqueue } from "@gt/kernel/job";
import { runJob } from "@gt/kernel/job-run";
import { openKernel } from "@gt/kernel/kernel";
import { timesOf } from "../../app/(studio)/projects/_port/realRead.ts";
import { hostA, jobId, LIVE, operator } from "../../packages/kernel/test/job-fixture.ts";
import { must } from "../../packages/kernel/test/helpers.ts";

const dir = mkdtempSync(path.join(tmpdir(), "gt-lotA-stopped-"));
const clock = { ms: Date.parse("2026-11-01T12:00:00.000Z") };
const k = must(openKernel(path.join(dir, "store.sqlite"), { clock: () => new Date(clock.ms) }));
const fx = liveEffects(k.store, blobStore(path.join(dir, "blobs")));
afterAll(() => {
  k.close();
  rmSync(dir, { recursive: true, force: true });
});

const stops: Producer = {
  lane: "cloud.google",
  plan: () => [{ name: "make", estimate: { seconds: 1, usd: 0.04 } }],
  perform: async () => ({ kind: "money-stop", message: "ceiling reached" }),
};

describe("Runs' real read of a money-stopped job", () => {
  it("carries the moment it stopped as its end", async () => {
    must(enqueue(k.store, { id: "stopped-1", of: { kind: "run", id: "run-s" }, producer: "p", lane: "cloud.google", mode: LIVE, ceilingUsd: 1 }, operator));
    const stoppedAt = clock.ms;
    const r = await runJob(fx, stops, jobId("stopped-1"), { holder: hostA, alive: () => true, sleep: async () => {} });
    must(r);
    const types = must(k.store.read((q) => q.all("SELECT type FROM events WHERE subject_id = 'stopped-1' ORDER BY seq").map((x) => String(x["type"]))));
    expect(types).toContain("job.stopped");
    clock.ms += 3_600_000;
    const state = must(k.store.read((q) => String(q.get("SELECT state FROM jobs WHERE id = 'stopped-1'")?.["state"])));
    expect(state).toBe("failed");
    const times = must(k.store.read((q) => timesOf(q, ["stopped-1"])));
    expect(times.get("stopped-1")?.end).toBe(stoppedAt);
  });
});
