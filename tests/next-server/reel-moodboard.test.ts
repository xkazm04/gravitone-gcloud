// A NEW REEL'S MOODBOARD JOB (lib/producers/reelMoodboard.ts, ./reelMoodboardActs.ts; WP-C 2026-11-22) on a temp
// kernel with a counted fake for the Codex image turn - codex itself never runs here. The receipt comes first and
// launches nothing; the confirm enqueues one job per thread at a time; a live drive makes three blobs and files ONE
// image turn onto the conversation thread; a dry drive draws stand-ins and calls nothing; t3 needs a frame transcript and attaches no image.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-reel-moodboard-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "unused.sqlite");
  process.env["REELS_STORE_DIR"] = path.join(dir, "reels");
  return dir;
});

import { existsSync, mkdtempSync } from "node:fs";
import path from "node:path";

import type { Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { blobStore } from "@gt/kernel/blob";
import { queryEvents } from "@gt/kernel/events-query";
import { openKernel } from "@gt/kernel/kernel";
import type { Store } from "@gt/kernel/store";

import type { AgentTurn } from "../../app/(studio)/reels/new/_agent/kinds.ts";
import { REEL_CHAT } from "../../app/(studio)/reels/new/_agent/kinds.ts";
import { currentThread, readThread } from "../../lib/chat/relay.ts";
import type { CodexRequest } from "../../lib/imaging/local/codex.ts";
import { blobRootOf } from "../../lib/kernelProcess.ts";
import { driveMoodboardJob, launchMoodboard, MOODBOARD_REQUEST, type MoodboardLaunch } from "../../lib/producers/reelMoodboard.ts";
import type { MoodboardEngines } from "../../lib/producers/reelMoodboardActs.ts";

const OP: Actor = { kind: "operator", id: "operator" };
const DRAFT = { title: "Who built the world's ships, 1950–2024", hook: "Which country built the most ships?", path: "Britain leads in 1950, Japan takes it in 1956, Korea in 2000 and China from 2010, with dated launches between" };

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

/** A fake image turn: distinct bytes per prompt, counted. */
function fakeEngines(): MoodboardEngines & { readonly asked: CodexRequest[] } {
  const asked: CodexRequest[] = [];
  return {
    asked,
    draw: async (req) => {
      asked.push(req);
      return { png: new TextEncoder().encode(`png:${asked.length}:${req.prompt.slice(-40)}`) };
    },
  };
}

let store: Store;
let location: string;
let thread: string;
beforeEach(() => {
  location = path.join(mkdtempSync(path.join(ROOT, "k-")), "kernel.sqlite");
  store = must(openKernel(location)).store;
  thread = must(currentThread(store, REEL_CHAT, OP));
});

const launched = (l: MoodboardLaunch): string => {
  if (l.kind !== "launched") throw new Error(`not launched: ${l.kind}`);
  return l.jobId;
};

describe("the moodboard job", () => {
  it("answers a receipt first, launches on its token, and never a second while one is open", () => {
    const receipt = must(launchMoodboard({ thread, draft: DRAFT, mode: "live", actor: OP, dryOnly: false, store }));
    if (receipt.kind !== "receipt") throw new Error(receipt.kind);
    expect(receipt.receipt.lines.map((l) => l.provider)).toEqual(["codex", "local"]);
    expect(receipt.receipt.totals.unpriced).toBe(1);
    expect(store.read((r) => r.all("SELECT id FROM jobs")).ok && must(store.read((r) => r.all("SELECT id FROM jobs")))).toHaveLength(0);
    const jobId = launched(must(launchMoodboard({ thread, draft: DRAFT, mode: "live", actor: OP, dryOnly: false, store, token: receipt.receipt.token })));
    expect(jobId).toBe(`job:reel-moodboard:${thread}:1`);
    expect(must(queryEvents(store, { type: [MOODBOARD_REQUEST], limit: 5 })).events).toHaveLength(1);
    expect(must(launchMoodboard({ thread, draft: DRAFT, mode: "live", actor: OP, dryOnly: false, store }))).toMatchObject({ kind: "existing", jobId });
    expect(must(launchMoodboard({ thread, draft: DRAFT, mode: "live", actor: OP, dryOnly: false, store, token: "stale" })).kind).toBe("existing");
  });

  it("refuses an idea parseIdea refuses, t3 without a transcript, and live in a dry-only process", () => {
    const bad = launchMoodboard({ thread, draft: { ...DRAFT, hook: "Britain wins" }, mode: "live", actor: OP, dryOnly: false, store });
    expect(!bad.ok && bad.error.message).toContain("hook is a question");
    const t3 = launchMoodboard({ thread, draft: DRAFT, technique: "t3", mode: "live", actor: OP, dryOnly: false, store });
    expect(!t3.ok && t3.error.message).toContain("frame transcript");
    const r = must(launchMoodboard({ thread, draft: DRAFT, mode: "live", actor: OP, dryOnly: true, store }));
    if (r.kind !== "receipt") throw new Error(r.kind);
    const live = launchMoodboard({ thread, draft: DRAFT, mode: "live", actor: OP, dryOnly: true, store, token: r.receipt.token });
    expect(!live.ok && live.error.message).toContain("GRAVITONE_DRY_ONLY");
  });

  it("draws three images live, stores three blobs and files one image turn on the thread", async () => {
    const e = fakeEngines();
    const r = must(launchMoodboard({ thread, draft: DRAFT, mode: "live", actor: OP, dryOnly: false, store }));
    if (r.kind !== "receipt") throw new Error(r.kind);
    const jobId = launched(must(launchMoodboard({ thread, draft: DRAFT, mode: "live", actor: OP, dryOnly: false, store, token: r.receipt.token })));
    const run = must(await driveMoodboardJob(store, location, jobId, { dryOnly: false, engines: e }));
    expect(run.outcome).toBe("done");
    expect(e.asked).toHaveLength(3);
    expect(new Set(e.asked.map((a) => a.prompt)).size).toBe(3);
    expect(e.asked.every((a) => a.aspect === "16:9" && a.refs === undefined)).toBe(true);

    const turns = must(readThread<AgentTurn>(store, REEL_CHAT, thread)).turns;
    expect(turns).toHaveLength(1);
    const piece = turns[0]?.pieces[0];
    if (piece?.kind !== "image") throw new Error("no image piece");
    expect(piece.job).toBe(jobId);
    expect(piece.images.map((i) => [i.n, i.technique])).toEqual([[1, "t2"], [2, "t2"], [3, "t2"]]);
    const blobs = blobStore(blobRootOf(store));
    for (const img of piece.images) expect(existsSync(must(blobs.pathOf({ sha256: img.sha, bytes: 0, mime: img.mime })))).toBe(true);
    expect(blobRootOf(store).startsWith(path.dirname(location))).toBe(true);
  });

  it("draws t3 from the draft's frame transcript, and attaches no image to any turn", async () => {
    const e = fakeEngines();
    const draft = { ...DRAFT, transcript: "top left: the year, condensed\nright: eight bars, the leader in gold" };
    const r = must(launchMoodboard({ thread, draft, technique: "t3", mode: "live", actor: OP, dryOnly: false, store }));
    if (r.kind !== "receipt") throw new Error(r.kind);
    const jobId = launched(must(launchMoodboard({ thread, draft, technique: "t3", mode: "live", actor: OP, dryOnly: false, store, token: r.receipt.token })));
    expect(must(await driveMoodboardJob(store, location, jobId, { dryOnly: false, engines: e })).outcome).toBe("done");
    expect(e.asked).toHaveLength(3);
    expect(e.asked.every((a) => a.refs === undefined)).toBe(true);
    expect(e.asked.every((a) => a.prompt.includes("- right: eight bars, the leader in gold"))).toBe(true);
  });

  it("draws stand-ins dry and calls nothing", async () => {
    const e = fakeEngines();
    const r = must(launchMoodboard({ thread, draft: DRAFT, mode: "dry", actor: OP, dryOnly: true, store }));
    if (r.kind !== "receipt") throw new Error(r.kind);
    const jobId = launched(must(launchMoodboard({ thread, draft: DRAFT, mode: "dry", actor: OP, dryOnly: true, store, token: r.receipt.token })));
    expect(must(await driveMoodboardJob(store, location, jobId, { dryOnly: true, engines: e })).outcome).toBe("done");
    expect(e.asked).toHaveLength(0);
    const piece = must(readThread<AgentTurn>(store, REEL_CHAT, thread)).turns[0]?.pieces[0];
    expect(piece?.kind === "image" && piece.images).toHaveLength(3);
  });
});
