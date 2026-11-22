// REJECT A REEL (lib/reel/reject.ts, the owner's rule of 2026-11-22: "keep prompts as rejected path, delete media
// files to free disk"), on a temp reel root, a temp exports root and a temp kernel. Pinned: only the operator rejects;
// an open reel job and a publishing slot refuse it before anything is touched; a dry plan deletes nothing; the reject
// records the film stop's drop (or the reel's own mark when there is no film), keeps reel.json, verdicts, recipe,
// NOTES.md, the table, the pages and their data, deletes every media file, the whole work folders and the reel's own
// exports-root copies (never a longer-named reel's), cancels its scheduled slots (rows kept), records each deletion as
// a `rejected` row with its bytes, and is idempotent; the rejected path stays on /reels, the canvas and the Library.
// And an older cut plays the cut it has, through the reel file door.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-reel-reject-"));
  process.env["REELS_STORE_DIR"] = path.join(dir, "reels");
  process.env["PUBLISH_EXPORTS_DIR"] = path.join(dir, "exports");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Result } from "@gt/domain/errors";
import { enqueue } from "@gt/kernel/job";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { getSlot } from "@gt/kernel/slots/read";
import { createSlot } from "@gt/kernel/slots/write";

import { realReels } from "../../app/(studio)/reels/_port/real.ts";
import { closeKernel } from "../../lib/kernelProcess.ts";
import { reelFeed } from "../../lib/library/feeds/reel.ts";
import { filmStageOf, filmSubjectSha } from "../../lib/reel/film.ts";
import { rejectReel } from "../../lib/reel/reject.ts";
import { archivedNameOf, exportsOfReel, planReject, reelFreedBytes, rejectDeletes, rejectRecordOf, slotFate } from "../../lib/reel/rejectPlan.ts";
import { readVerdicts, reelFileStat } from "../../lib/reel/store.ts";
import { parseState } from "../../lib/reel/state.ts";
import type { FilmRecord, ReelState } from "../../lib/reel/types.ts";

const REELS = path.join(ROOT, "reels");
const EXPORTS = path.join(ROOT, "exports");
const OP = { kind: "operator", id: "test" } as const;
const NOW = new Date("2026-11-22T12:00:00.000Z");
const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const words = <T>(r: Result<T>): string => (r.ok ? "ok" : `${r.error.code}: ${r.error.message}`);

const put = (rel: string, bytes: number): void => {
  const abs = path.join(REELS, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, Buffer.alloc(bytes, 7));
};
const there = (rel: string): boolean => existsSync(path.join(REELS, rel));
const stateOf = (slug: string): ReelState => {
  const s = parseState(JSON.parse(readFileSync(path.join(REELS, slug, "reel.json"), "utf8")));
  if (typeof s === "string") throw new Error(s);
  return s;
};

const IDEA = { title: "Tiny Reject", hook: "Who is rejected?", path: "A reel rejected from the canvas on 22 November 2026, its prompts kept and its films freed." };
const FILM: FilmRecord = {
  frames: 120,
  authoredAt: "2026-11-20T00:00:00.000Z",
  renders: {
    desktop: { file: "film-desktop.mp4", frames: 120, seconds: 4, bytes: 4000, sha: "a".repeat(64), renderedAt: "2026-11-21T00:00:00.000Z" },
    phone: { file: "film-phone.mp4", frames: 60, seconds: 2, bytes: 2000, sha: "b".repeat(64), renderedAt: "2026-11-21T00:00:00.000Z" },
  },
  copies: {},
  thumbs: { desktop: ["thumbs/d-00.jpg"], phone: ["thumbs/p-00.jpg"], poster: "poster.jpg" },
};

function filmReel(slug: string): void {
  const state: ReelState = { v: 1, slug, stage: "planned", idea: IDEA, cuts: {}, film: FILM, updatedAt: "2026-11-21T00:00:00.000Z" };
  writeFileSync(path.join(REELS, slug, "reel.json"), JSON.stringify(state, null, 2));
}

let k: Kernel;

beforeAll(() => {
  // The film reel: media, the work folders, and the prompts it keeps.
  for (const [rel, n] of [
    ["film/film-desktop.mp4", 4000], ["film/film-phone.mp4", 2000], ["film/mix-desktop.mp4", 300], ["film/bed.m4a", 500], ["film/poster.jpg", 40],
    ["film/thumbs/d-00.jpg", 30], ["film/thumbs/p-00.jpg", 20], ["film/stills/s1.png", 50], ["film/still.png", 10],
    ["film/reel-desktop.html", 9], ["film/reel.html", 8], ["film/reel.js", 7], ["film/data/rows.json", 6], ["film/publish.json", 5],
    ["review/f-1.png", 60], ["review/notes.json", 3], ["_ws/author/inputs/brief.json", 4], ["sound/take.wav", 700],
    ["table.json", 11], ["NOTES.md", 12], ["data-card.png", 80],
  ] as const) put(`tiny-reject/${rel}`, n);
  filmReel("tiny-reject");
  // A reel whose name starts with this one's: its exports are its own.
  put("tiny-reject-extra/table.json", 2);
  writeFileSync(path.join(REELS, "tiny-reject-extra", "reel.json"), JSON.stringify({ v: 1, slug: "tiny-reject-extra", stage: "idea", idea: IDEA, cuts: {}, updatedAt: "2026-11-21T00:00:00.000Z" }));
  mkdirSync(EXPORTS, { recursive: true });
  for (const n of ["reel-tiny-reject-desktop.mp4", "reel-tiny-reject-desktop.json", "reel-tiny-reject-phone-0a1b2c3d.mp4", "reel-tiny-reject-extra-desktop.mp4"]) writeFileSync(path.join(EXPORTS, n), Buffer.alloc(n.endsWith(".mp4") ? 900 : 9, 1));
  // A busy reel: a render job open on it.
  put("busy-reel/table.json", 2);
  writeFileSync(path.join(REELS, "busy-reel", "reel.json"), JSON.stringify({ v: 1, slug: "busy-reel", stage: "idea", idea: IDEA, cuts: {}, updatedAt: "2026-11-21T00:00:00.000Z" }));
  // An older cut: a plan and a short cut, no film.
  for (const [rel, n] of [["short/render/strip.mp4", 1500], ["short/render/poster.jpg", 40], ["short/render/gates.json", 3], ["short/shot/shot.mp4", 600], ["short/out/strip.html", 9], ["short/proof/sheet.png", 70], ["plan-short.json", 4]] as const) put(`old-cut/${rel}`, n);
  writeFileSync(path.join(REELS, "old-cut", "reel.json"), JSON.stringify({ v: 1, slug: "old-cut", stage: "planned", idea: IDEA, tableSha: "c".repeat(64), cuts: { short: { stage: "cut", frames: 900, dataSha: "d".repeat(64) } }, updatedAt: "2026-11-21T00:00:00.000Z" }));

  k = must(openKernel(path.join(ROOT, "kernel.sqlite"), { snapshotDir: ROOT }));
  must(enqueue(k.store, { id: "job:reel-render:busy-reel:1", of: { kind: "run", id: "reel:busy-reel/render" }, producer: "reel-render", lane: "box.render" }, OP));
  for (const [id, item] of [["sl-reel-tiny-reject-desktop", "reel-tiny-reject-desktop"], ["sl-reel-tiny-reject-extra-desktop", "reel-tiny-reject-extra-desktop"]] as const) {
    must(createSlot(k.store, { id, libraryItemId: `video:export:${item}`, channel: "youtube", at: "2026-12-01T10:00:00.000Z", title: "Tiny", description: "", tags: [] }, OP));
  }
});

afterAll(() => {
  k?.close();
  // The /reels real side reads its jobs through the process's kernel (the same temp file).
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("the reject's pure rules", () => {
  it("deletes media and the work folders, keeps the prompts", () => {
    for (const rel of ["film/film-desktop.mp4", "film/bed.m4a", "data-card.png", "review/notes.json", "_ws/author/inputs/brief.json", "film/thumbs/d-00.jpg", "short/render/strip.webm"]) expect(rejectDeletes(rel), rel).toBe(true);
    for (const rel of ["reel.json", "verdicts.json", "RECIPE.md", "NOTES.md", "table.json", "film/reel.js", "film/data/rows.json", "film/publish.json", "short/render/gates.json", "reviewer.json"]) expect(rejectDeletes(rel), rel).toBe(false);
    const { targets, kept } = planReject([{ rel: "review/a.png", bytes: 5 }, { rel: "review/b.json", bytes: 2 }, { rel: "film/x.mp4", bytes: 9 }, { rel: "table.json", bytes: 1 }], true);
    expect(targets).toEqual([{ rel: "film/x.mp4", file: "x.mp4", bytes: 9 }, { rel: "review/", file: "reel:review/", bytes: 7 }]);
    expect(kept).toEqual(["table.json"]);
    expect(archivedNameOf("film/poster.jpg", false)).toBe("reel:film/poster.jpg");
  });

  it("finds a reel's exports by the longest slug, records a drop only on an open film stop, cancels only what has not gone out", () => {
    expect(exportsOfReel(["reel-a-desktop.mp4", "reel-a-b-desktop.mp4", "reel-a-phone.partial.mp4", "other.mp4"], "a", ["a", "a-b"])).toEqual(["reel-a-desktop.mp4", "reel-a-phone.partial.mp4"]);
    expect(rejectRecordOf({ stage: "review", hasSubject: true, heldOnSubject: false, marked: false })).toBe("drop");
    expect(rejectRecordOf({ stage: "released", hasSubject: true, heldOnSubject: true, marked: false })).toBe("mark");
    expect(rejectRecordOf({ stage: "cut", hasSubject: false, heldOnSubject: false, marked: false })).toBe("mark");
    expect(rejectRecordOf({ stage: "dropped", hasSubject: true, heldOnSubject: true, marked: false })).toBe("already");
    expect(rejectRecordOf({ stage: "idea", hasSubject: false, heldOnSubject: false, marked: true })).toBe("already");
    expect(["scheduled", "missed", "failed", "publishing", "published", "cancelled"].map((state) => slotFate({ id: "x", state }))).toEqual(["cancel", "cancel", "cancel", "block", "leave", "leave"]);
    expect(reelFreedBytes({ film: { ...FILM, archived: [{ file: "a", bytes: 3, rule: "rejected", at: "x" }] }, rejected: { at: "x", by: "operator", archived: [{ file: "b", bytes: 4, rule: "rejected", at: "x" }] } })).toBe(7);
  });
});

describe("rejecting a reel", () => {
  it("is the operator's, and an open job refuses it before anything is touched", async () => {
    expect(words(await rejectReel("tiny-reject", { by: "agent", store: k.store }))).toBe("refused: reel tiny-reject: only the operator rejects a reel");
    const busy = await rejectReel("busy-reel", { by: "operator", store: k.store });
    expect(!busy.ok && busy.error.code).toBe("conflict");
    expect(!busy.ok && busy.error.message).toContain("job:reel-render:busy-reel:1 is queued");
    expect(stateOf("busy-reel").rejected).toBeUndefined();
    expect(words(await rejectReel("no-such-reel", { by: "operator", store: k.store }))).toMatch(/^not-found: /);
  });

  it("dry, plans every deletion and its slots and touches nothing", async () => {
    const plan = must(await rejectReel("tiny-reject", { by: "operator", store: k.store, dry: true, now: () => NOW }));
    expect(plan.recorded).toBe("drop");
    expect(plan.deleted.map((d) => d.file).sort()).toEqual(
      ["bed.m4a", "film-desktop.mp4", "film-phone.mp4", "mix-desktop.mp4", "poster.jpg", "still.png", "stills/", "thumbs/", "reel:data-card.png", "reel:review/", "reel:_ws/", "reel:sound/", "exports:reel-tiny-reject-desktop.json", "exports:reel-tiny-reject-desktop.mp4", "exports:reel-tiny-reject-phone-0a1b2c3d.mp4"].sort(),
    );
    expect(plan.bytes).toBe(4000 + 2000 + 300 + 500 + 40 + 50 + 50 + 10 + 80 + 63 + 4 + 700 + 9 + 900 + 900);
    expect(plan.slots).toEqual(["sl-reel-tiny-reject-desktop"]);
    expect(there("tiny-reject/film/film-desktop.mp4") && existsSync(path.join(EXPORTS, "reel-tiny-reject-desktop.mp4"))).toBe(true);
    expect(must(getSlot(k.store, "sl-reel-tiny-reject-desktop")).slot.state).toBe("scheduled");
  });

  it("drops the film, keeps the prompts, deletes the media and its exports, cancels its slot and records the bytes", async () => {
    const r = must(await rejectReel("tiny-reject", { by: "operator", who: "owner", reason: "the borders are guesses", store: k.store, now: () => NOW }));
    expect(r.recorded).toBe("drop");
    expect(r.deleted).toHaveLength(15);
    for (const rel of ["reel.json", "verdicts.json", "verdicts.log.jsonl", "recipe.json", "RECIPE.md", "NOTES.md", "table.json", "film/reel-desktop.html", "film/reel.html", "film/reel.js", "film/data/rows.json", "film/publish.json"]) expect(there(`tiny-reject/${rel}`), rel).toBe(true);
    for (const rel of ["film/film-desktop.mp4", "film/film-phone.mp4", "film/mix-desktop.mp4", "film/bed.m4a", "film/poster.jpg", "film/still.png", "film/thumbs", "film/stills", "data-card.png", "review", "_ws", "sound"]) expect(there(`tiny-reject/${rel}`), rel).toBe(false);
    expect(existsSync(path.join(EXPORTS, "reel-tiny-reject-desktop.mp4")) || existsSync(path.join(EXPORTS, "reel-tiny-reject-phone-0a1b2c3d.mp4"))).toBe(false);
    expect(existsSync(path.join(EXPORTS, "reel-tiny-reject-extra-desktop.mp4"))).toBe(true);
    expect(must(getSlot(k.store, "sl-reel-tiny-reject-desktop")).slot.state).toBe("cancelled");
    expect(must(getSlot(k.store, "sl-reel-tiny-reject-extra-desktop")).slot.state).toBe("scheduled");

    const state = stateOf("tiny-reject");
    const verdicts = await readVerdicts(path.join(REELS, "tiny-reject"));
    expect(verdicts.stops.film).toMatchObject({ verdict: "drop", by: "operator", note: "the borders are guesses", of: filmSubjectSha(FILM, "film"), round: 1 });
    expect(filmStageOf(state, verdicts)).toBe("dropped");
    expect(state.film?.archived?.every((a) => a.rule === "rejected" && a.at === NOW.toISOString())).toBe(true);
    expect(reelFreedBytes(state)).toBe(r.bytes);
    const recipe = readFileSync(path.join(REELS, "tiny-reject", "RECIPE.md"), "utf8");
    expect(recipe).toContain("- film: drop");
    expect(recipe).toContain("`film-desktop.mp4` 0.0 MB, rejected");
  });

  it("is idempotent: a second reject finds the reel out of the walk and nothing to delete", async () => {
    const before = readFileSync(path.join(REELS, "tiny-reject", "reel.json"), "utf8");
    const again = must(await rejectReel("tiny-reject", { by: "operator", store: k.store, now: () => new Date("2026-11-23T00:00:00.000Z") }));
    expect(again).toMatchObject({ recorded: "already", deleted: [], slots: [], bytes: 0 });
    expect(readFileSync(path.join(REELS, "tiny-reject", "reel.json"), "utf8")).toBe(before);
  });

  it("marks a reel with no film, records its deletions in the mark, and plays nothing it no longer has", async () => {
    const page = await realReels.reel("old-cut");
    expect(page?.media.cut).toEqual({ src: "/api/foundry/file?kind=reel&run=old-cut&path=short%2Frender%2Fstrip.mp4", cut: "short", kind: "strip", poster: "/api/foundry/file?kind=reel&run=old-cut&path=short%2Frender%2Fposter.jpg" });
    // The page's URL names a file the reel door serves.
    expect((await reelFileStat("old-cut", "short/render/strip.mp4")).size).toBe(1500);

    const r = must(await rejectReel("old-cut", { by: "operator", store: k.store, now: () => NOW }));
    expect(r.recorded).toBe("mark");
    const s = stateOf("old-cut");
    expect(s.rejected).toMatchObject({ at: NOW.toISOString(), by: "operator" });
    expect(s.rejected?.archived?.map((a) => a.file).sort()).toEqual(["reel:short/proof/sheet.png", "reel:short/render/poster.jpg", "reel:short/render/strip.mp4", "reel:short/shot/shot.mp4"]);
    expect(there("old-cut/short/out/strip.html") && there("old-cut/short/render/gates.json") && there("old-cut/plan-short.json")).toBe(true);
    expect(filmStageOf(s, await readVerdicts(path.join(REELS, "old-cut")))).toBe("dropped");
    const after = await realReels.reel("old-cut");
    expect(after?.stage).toBe("dropped");
    expect(after?.media.cut).toBeUndefined();
    expect(after?.archivedBytes).toBe(1500 + 40 + 600 + 70);
  });

  it("stays a rejected path: /reels with no poster, and the Library with its recipe and no media", async () => {
    const row = (await realReels.listReels()).find((x) => x.slug === "tiny-reject");
    expect(row).toMatchObject({ stage: "dropped", strip: [] });
    expect(row?.poster).toBeUndefined();
    const shelf = await reelFeed.read({ universe: "real" });
    const items = new Map(shelf.items.map((x) => [x.item.id, x]));
    for (const slug of ["tiny-reject", "old-cut"]) {
      const it = items.get(`video:reel:${slug}`);
      expect(it?.item.state, slug).toBe("rejected");
      expect(it?.file, slug).toBeUndefined();
      expect(it?.meta, slug).toMatch(/^rejected · \d+\.\d\d GB freed$/);
      expect(it?.extras.prompt, slug).toBe(readFileSync(path.join(REELS, slug, "RECIPE.md"), "utf8"));
    }
    expect(items.has("video:reel:busy-reel")).toBe(false);
  });
});
