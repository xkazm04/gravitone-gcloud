// THE ARCHIVED REELS FEED (the owner's ruling of 2026-11-22): lib/library/feeds/reel.ts over a temp reels root,
// into an in-memory kernel through the real sync (lib/library/project.ts syncLibrary), read back through the
// Library's own detail - so the item is one the index accepts, its poster its cover and its recipe its text.
// Pinned: a reel is shelved only once both masters are archived; a reel still holding a master is not.

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-reel-feed-"));
  process.env["REELS_STORE_DIR"] = path.join(dir, "reels");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { blobStore } from "@gt/kernel/blob";
import { openKernel } from "@gt/kernel/kernel";
import { libraryDetail } from "@gt/kernel/library/detail";

import { reelFeed, reelItemId } from "../../lib/library/feeds/reel.ts";
import { LIBRARY_FEEDS } from "../../lib/library/fresh.ts";
import { syncLibrary } from "../../lib/library/project.ts";
import type { ArchivedFile, FilmRecord, ReelState } from "../../lib/reel/types.ts";

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const AT = "2026-11-20T04:00:00.000Z";
const film = (archived: readonly ArchivedFile[]): FilmRecord => ({
  frames: 300,
  renders: {
    desktop: { file: "film-desktop.mp4", frames: 300, seconds: 10, bytes: 2_000_000_000, sha: "d".repeat(64), renderedAt: "2026-11-01T00:00:00.000Z" },
    phone: { file: "film-phone.mp4", frames: 150, seconds: 5, bytes: 500, sha: "p".repeat(64), renderedAt: "2026-11-01T00:00:00.000Z" },
  },
  copies: {},
  thumbs: { desktop: [], phone: [], poster: "poster.jpg" },
  archived,
});
const row = (file: string, bytes: number): ArchivedFile => ({ file, bytes, rule: "master-14d", at: AT });

function seed(slug: string, f: FilmRecord, recipe: string): void {
  const dir = path.join(ROOT, "reels", slug);
  mkdirSync(path.join(dir, "film"), { recursive: true });
  const state: ReelState = { v: 1, slug, stage: "idea", idea: { title: `Title of ${slug}`, hook: "Who?", path: "A test reel the Library shelves once its masters are gone." }, cuts: {}, film: f, updatedAt: AT };
  writeFileSync(path.join(dir, "reel.json"), JSON.stringify(state));
  writeFileSync(path.join(dir, "RECIPE.md"), recipe);
  writeFileSync(path.join(dir, "film", "poster.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
}

describe("the archived reels feed", () => {
  it("is a Library feed", () => {
    expect(LIBRARY_FEEDS).toContain(reelFeed);
  });

  it("shelves a reel whose masters are both archived, with its poster and its recipe, and no other", async () => {
    seed("gone", film([row("film-desktop.mp4", 2_000_000_000), row("film-phone.mp4", 500)]), "# Gone\n\n- Suno style: dark ambient");
    seed("half", film([row("film-desktop.mp4", 2_000_000_000)]), "# Half");
    const read = await reelFeed.read({ universe: "real" });
    expect(read.skipped).toEqual([]);
    expect(read.items.map((i) => i.item.id)).toEqual([reelItemId("gone")]);
    const it0 = read.items[0];
    expect(it0?.item).toMatchObject({ kind: "video", origin: "reel", title: "Title of gone", vocabulary: { format: "reel", captions: "none" }, source: "real", at: AT });
    expect(it0?.extras.prompt).toContain("Suno style: dark ambient");
    expect(it0?.meta).toContain("2.00 GB archived");
    expect(it0?.file).toEqual({ abs: path.join(ROOT, "reels", "gone", "film", "poster.jpg"), mime: "image/jpeg" });

    const k = openKernel(":memory:");
    if (!k.ok) throw k.error;
    try {
      const one = await syncLibrary(k.value.store, blobStore(path.join(ROOT, "blobs")), [reelFeed], { universe: "real" });
      if (!one.ok) throw one.error;
      expect(one.value.feeds[0]).toMatchObject({ feed: "reels", items: 1, inserted: 1 });
      expect(one.value.feeds[0]?.failed).toBeUndefined();
      const d = libraryDetail(k.value.store, reelItemId("gone"));
      if (!d.ok) throw d.error;
      expect(d.value.item).toMatchObject({ kind: "video", origin: "reel" });
      expect(d.value.item.media?.mime).toBe("image/jpeg");
      expect(d.value.row.cover.blobSha).toBe(d.value.item.media?.sha256);
      expect(d.value.extras.prompt).toContain("# Gone");
    } finally {
      k.value.close();
    }
  });
});
