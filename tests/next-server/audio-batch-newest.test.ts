// THE BATCH ROOM'S STATE (spark audio-compose-unify WP-F2): lib/sound/batchList.ts `newestBatch` over a real sound
// store in a temp dir, and the overview card's words for it (app/(studio)/audio/_overview/roomState.ts batchState).
//   · a music batch is read from its N `sj-<batch>-<i>` Suno drafts: the brief's first words, the drafts held, the
//     newest batch by when it was queued; a draft no batch made (a Floor or lane draft) is not a batch;
//   · an sfx batch is read from its brief file: the run id's clip count, the batch id's minted instant;
//   · no batch yet is the absence in words; a suno.json that does not parse throws (the overview holds it: no foot).
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const p = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(p.join(os.tmpdir(), "gt-batch-newest-"));
  process.env["SOUND_STORE_DIR"] = p.join(dir, "sound");
  return dir;
});
const SOUND = path.join(ROOT, "sound");

import { blankBatch, batchBrief } from "@gt/ui/components/audio/batch.ts";

import { batchState } from "../../app/(studio)/audio/_overview/roomState.ts";
import { mintBatchId } from "../../lib/sound/batch.ts";
import { batchMintedAt, fewWords, newestBatch } from "../../lib/sound/batchList.ts";
import { sfxRunId, writeBrief } from "../../lib/sound/sfxJob.ts";

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
beforeEach(() => {
  rmSync(SOUND, { recursive: true, force: true });
  mkdirSync(SOUND, { recursive: true });
});

const NOW = Date.parse("2026-11-22T12:00:00.000Z");
const job = (id: string, title: string, enqueuedAt: number) => ({ id, proposalId: "", fields: { title, style: "warm tape synthwave", lyrics: "[Instrumental]" }, lane: { axis: "group", value: "ungrouped" }, state: "queued", models: [], enqueuedAt, clipIds: [] });
const suno = (jobs: readonly object[]): void => writeFileSync(path.join(SOUND, "suno.json"), JSON.stringify({ version: 1, queue: { running: false }, proposals: [], jobs, clips: [] }));

describe("batchMintedAt", () => {
  it("reads back the instant mintBatchId wrote, and nothing from an id that does not say", () => {
    const id = mintBatchId(NOW, "a1b2c3");
    expect(batchMintedAt(id)).toBe(NOW);
    expect(batchMintedAt("b123")).toBeNull();
    expect(batchMintedAt("sj-xyz")).toBeNull();
  });
  it("fewWords keeps the first six words", () => {
    expect(fewWords("  slow   dusty boom bap with vinyl crackle and a lonely sax ")).toBe("slow dusty boom bap with vinyl");
  });
});

describe("newestBatch", () => {
  it("no batch yet: null for both kinds, and the absence in words", async () => {
    expect(await newestBatch("music")).toBeNull();
    expect(await newestBatch("sfx")).toBeNull();
    expect(batchState(null, "music", NOW)).toEqual({ kind: "none", label: "no batch yet" });
  });

  it("music: the newest batch's drafts, counted, by the brief's words; other drafts are not a batch", async () => {
    const old = mintBatchId(NOW - 3 * 86_400_000, "000001");
    const fresh = mintBatchId(NOW - 2 * 3_600_000, "000002");
    suno([
      job(`sj-${old}-1`, "Old batch title", NOW - 3 * 86_400_000),
      job(`sj-${fresh}-1`, "Night drive over wet neon streets", NOW - 2 * 3_600_000),
      job(`sj-${fresh}-2`, "Night drive over wet neon streets", NOW - 2 * 3_600_000),
      job(`sj-${fresh}-3`, "Night drive over wet neon streets", NOW - 2 * 3_600_000),
      job("sj-floor-abc123", "A floor draft", NOW),
      job("sj-0a0a0a0a01", "A lane draft", NOW),
    ]);
    const b = await newestBatch("music");
    expect(b).toEqual({ batch: fresh, words: "Night drive over wet neon streets", units: 3, at: NOW - 2 * 3_600_000 });
    expect(batchState(b, "music", NOW)).toEqual({ kind: "latest", title: "Night drive over wet neon streets", meta: "3 drafts · 2 h ago" });
    expect(await newestBatch("sfx")).toBeNull();
  });

  it("sfx: the newest brief file, its clip count and its minted age", async () => {
    const brief = batchBrief("sfx", { ...blankBatch("sfx"), prompt: "heavy wooden door slams shut in a stone hall", count: 4 });
    const older = mintBatchId(NOW - 86_400_000, "00000a");
    const newer = mintBatchId(NOW - 30 * 60_000, "00000b");
    await writeBrief(sfxRunId(older, 2), batchBrief("sfx", { ...blankBatch("sfx"), prompt: "glass breaking", count: 2 }));
    await writeBrief(sfxRunId(newer, 4), brief);
    const b = await newestBatch("sfx");
    expect(b).toEqual({ batch: newer, words: "heavy wooden door slams shut in", units: 4, at: NOW - 30 * 60_000 });
    expect(batchState(b, "sfx", NOW)).toEqual({ kind: "latest", title: "heavy wooden door slams shut in", meta: "4 clips · 30 min ago" });
    expect(batchState({ words: "", units: 1, at: null }, "sfx", NOW)).toEqual({ kind: "latest", title: "untitled", meta: "1 clip" });
  });

  it("a suno.json that does not parse throws (the overview then draws no foot), never an absence", async () => {
    writeFileSync(path.join(SOUND, "suno.json"), "{ not json");
    await expect(newestBatch("music")).rejects.toThrow(/not valid JSON/);
  });
});
