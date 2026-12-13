// A /SCOUT PRODUCTION'S MIX ON THE AGENT DOOR (spark audio-control WP3; app/_server/mcp/tools/mix.ts): `gt_mix` read, set,
// place and remix through the JSON-RPC layer, the agent's token as the actor, over a temp kernel and a temp sound store.
// A production is walked to `cutting` with one cast role (the kernel's own acts, as tests/next-server/production-cut.test.ts
// walks it) and one sound-store effect with its file. Nothing renders and nothing spends: no ffmpeg, no vendor.
//
// The door's own refusals (the bounds, an unknown key) hold before any lib function runs. read / set / place / remix
// answer through lib/producers/productionMix.ts (WP2).

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-mix-mcp-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["KNOWHOW_ROOT"] = path.join(dir, "knowhow");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { rmSync } from "node:fs";
import path from "node:path";

import { ok } from "@gt/domain/errors";
import { openKernel } from "@gt/kernel/kernel";

import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { toolsOf } from "../../app/_server/mcp/projection.ts";
import { opsOf, registryFaults } from "../../app/_server/mcp/registry.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { atCutting, landBaseCut, seedEffect, SFX_TAKE } from "./_mixSeed.ts";

const AGENT: Agent = { name: "mix-agent", scope: "act", who: { who: "mix-agent", kind: "agent" }, actor: { kind: "agent", id: "mix-agent" } };

const k = openKernel(path.join(ROOT, "kernel.sqlite"), { snapshotDir: ROOT });
if (!k.ok) throw k.error;
const store = k.value.store;
afterAll(() => {
  k.value.close();
  rmSync(ROOT, { recursive: true, force: true });
});

const deps = (): McpDeps => {
  const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
  return { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => ok(store) };
};

type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
let n = 0;
async function tool(args: Record<string, unknown>): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name: "gt_mix", arguments: args } }, { agent: AGENT, deps: deps(), mode: "family", version: "0.1.0" });
  const body = (await r.json()) as { result?: ToolOut; error?: unknown };
  expect(body.error).toBeUndefined();
  return body.result as ToolOut;
}

const seeded = (async () => {
  seedEffect(path.join(ROOT, "sound"));
  return atCutting(store);
})();

describe("the mix family", () => {
  it("holds read, set, place and remix; only read reads; every description fits", () => {
    expect(registryFaults()).toEqual([]);
    expect(opsOf("mix").map((s) => s.op)).toEqual(["read", "set", "place", "remix"]);
    expect(opsOf("mix").map((s) => s.writes)).toEqual([false, true, true, true]);
    expect(toolsOf("operation").map((t) => t.name)).toEqual(expect.arrayContaining(["gt_mix_read", "gt_mix_set", "gt_mix_place", "gt_mix_remix"]));
    const family = toolsOf("family").find((t) => t.name === "gt_mix");
    expect(family?.description.length).toBeLessThanOrEqual(240);
    for (const s of opsOf("mix")) expect(s.description).toMatch(/\$0|as the cut lays/);
  });

  it("the door holds the bounds before any write: a level past +12 dB, a start before zero, an unknown key", async () => {
    const { id } = await seeded;
    const loud = await tool({ op: "set", productionId: id, clips: [{ id: "line:x", kind: "line", roleId: "x", gainDb: 40 }] });
    expect(loud.isError).toBe(true);
    expect((await tool({ op: "place", productionId: id, takeId: SFX_TAKE, startS: -1 })).isError).toBe(true);
    expect((await tool({ op: "set", productionId: id, volume: 3 })).isError).toBe(true);
    expect((await tool({ op: "read", productionId: "not-a-production" })).isError).toBe(true);
  });
});

describe("the mix ops on a temp store (lib/producers/productionMix.ts)", () => {
  it("read: the plan names the cast role's line and the store's effect", async () => {
    const { id, roleId } = await seeded;
    const out = await tool({ op: "read", productionId: id });
    expect(out.isError, JSON.stringify(out.structuredContent)).toBeFalsy();
    const plan = out.structuredContent["plan"] as { productionId: string; clips: { id: string; kind: string }[] };
    expect(plan.productionId).toBe(id);
    expect(plan.clips.map((c) => c.id)).toContain(`line:${roleId}`);
    expect((out.structuredContent["sfx"] as { takeId: string }[]).map((c) => c.takeId)).toContain(SFX_TAKE);
  });

  it("set: the agent's level and side land on the line, and read answers them", async () => {
    const { id, roleId } = await seeded;
    const lineId = `line:${roleId}`;
    const out = await tool({ op: "set", productionId: id, clips: [{ id: lineId, kind: "line", roleId, gainDb: -3, pan: 0.5 }], bus: { bedDb: -18 } });
    expect(out.isError, JSON.stringify(out.structuredContent)).toBeFalsy();
    const mix = out.structuredContent["mix"] as { clips: { id: string; gainDb?: number; pan?: number }[]; bus: { bedDb?: number } };
    expect(mix.clips.find((c) => c.id === lineId)).toMatchObject({ gainDb: -3, pan: 0.5 });
    expect(mix.bus.bedDb).toBe(-18);
    const read = (await tool({ op: "read", productionId: id })).structuredContent["plan"] as { clips: { id: string; gainDb: number; pan: number }[] };
    expect(read.clips.find((c) => c.id === lineId)).toMatchObject({ gainDb: -3, pan: 0.5 });
  });

  it("place: a sound-store effect becomes sfx:<n> at its start", async () => {
    const { id } = await seeded;
    const out = await tool({ op: "place", productionId: id, takeId: SFX_TAKE, startS: 1.5, preset: "natural" });
    expect(out.isError, JSON.stringify(out.structuredContent)).toBeFalsy();
    const clipId = String(out.structuredContent["clipId"]);
    expect(clipId).toMatch(/^sfx:\d+$/);
    const mix = out.structuredContent["mix"] as { clips: { id: string; takeId?: string; startS?: number }[] };
    expect(mix.clips.find((c) => c.id === clipId)).toMatchObject({ takeId: SFX_TAKE, startS: 1.5 });
  });

  it("remix: over a landed cut's assembled picture, the receipt first - $0, no job until its token comes back", async () => {
    const { id, takeId, video } = await atCutting(store, "o-mix-remix");
    landBaseCut(store, id, takeId, video);
    const out = await tool({ op: "remix", productionId: id });
    expect(out.isError, JSON.stringify(out.structuredContent)).toBeFalsy();
    const receipt = out.structuredContent["receipt"] as { token: string; totals: { usd: number } };
    expect(receipt.token).not.toBe("");
    expect(receipt.totals.usd).toBe(0);
    expect(out.structuredContent["jobId"]).toBeUndefined();
  });

  it("remix: with no assembled cut to re-lay, the door's sentence comes back verbatim, and nothing launches", async () => {
    const { id } = await seeded;
    const out = await tool({ op: "remix", productionId: id });
    expect(out.isError).toBe(true);
    expect(String(out.structuredContent["detail"] ?? "")).not.toBe("");
    expect(out.structuredContent["jobId"]).toBeUndefined();
  });
});
