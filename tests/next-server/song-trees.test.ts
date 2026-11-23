// SONG TREES, THE STORE SIDE (spark rubric-song-trees WP1): lib/sound/songTrees.ts over a real sound store and a real
// kernel, both in a temp dir (the operator's store is never opened). Takes are filed through createTake, suno.json and
// the sidecar are written by hand where a test needs a shape. What it holds:
//   · the read: judged live music takes + live kept clips, a pulled take merged into its clip, derived songs from
//     parentId (version / master) and a cover's winner, same-title suggestions on loose tracks, archived / unjudged /
//     sfx / dropped excluded; a missing sidecar is empty, an unreadable one an error naming the file;
//   · the acts: match into a derived song materializes it, writes the sidecar and appends one event; a replayed op id
//     appends nothing; a root, an unknown key and a parent outside the song are refused; unmatch moves children up
//     and cuts the link; a new tree; scoring a take track (rateTake) and a clip-only track (clip ratings merged);
//   · fixture mode refuses every write.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const FLAGS = vi.hoisted(() => ({ fixture: false }));
vi.mock("../../lib/fixtures/mode.ts", () => ({
  get FIXTURE_MODE() {
    return FLAGS.fixture;
  },
  OUT_DIRNAME: "foundry-out",
  STUDIO_DB_NAME: "gravitone-studio",
}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-song-trees-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "sound-ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { TrackKey } from "@gt/domain/songTree";
import { queryEvents } from "@gt/kernel/events-query";

import { closeKernel, kernel } from "../../lib/kernelStore.ts";
import { matchTrack, newSongTree, readSongTrees, scoreTrack, unmatchTrack, type SongTreeRead } from "../../lib/sound/songTrees.ts";
import { songTreesPath } from "../../lib/sound/songTrees/sidecar.ts";
import { createTake, patchTake } from "../../lib/sound/takes.ts";
import type { SoundTake } from "../../lib/sound/types.ts";
import type { SunoClip } from "../../lib/suno/types.ts";

afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

const SOUND = path.join(ROOT, "sound");
const WAV = { bytes: new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0]), mime: "audio/wav", name: "t.wav" };

async function take(meta: Partial<SoundTake>): Promise<SoundTake> {
  return (await createTake({ kind: "music", verdict: "kept", ...meta }, WAV)).take;
}

const clip = (id: string, songId: string, title: string, extra: Partial<SunoClip> = {}): SunoClip => ({
  id, songId, title, url: `https://suno.com/song/${songId}`, audioUrl: `https://cdn.example/${songId}.mp3`, imageUrl: null, durationS: 120,
  origin: "library", jobId: null, model: "v6", createdAt: Date.parse("2026-11-01T00:00:00Z"), verdict: "keep", ...extra,
});

function writeSuno(clips: SunoClip[]): void {
  mkdirSync(SOUND, { recursive: true });
  writeFileSync(path.join(SOUND, "suno.json"), JSON.stringify({ version: 1, queue: { running: false }, proposals: [], jobs: [], clips }));
}

const readSuno = (): { clips: SunoClip[] } => JSON.parse(readFileSync(path.join(SOUND, "suno.json"), "utf8"));

function events(type: string): readonly { readonly key?: string; readonly data: unknown }[] {
  const k = kernel();
  if (!k.ok) throw k.error;
  const q = queryEvents(k.value.store, { type: [type], limit: 100 });
  if (!q.ok) throw q.error;
  return q.value.events;
}

async function read(): Promise<SongTreeRead> {
  const r = await readSongTrees();
  if (!r.ok) throw r.error;
  return r.value;
}

const ids: Record<string, string> = {};
const K = (name: string): TrackKey => `take:${ids[name]}` as TrackKey;

describe("an empty store", () => {
  it("reads as empty (no sidecar, no suno.json)", async () => {
    const r = await read();
    expect(r).toEqual({ tracks: {}, songs: [], loose: [] });
  });
});

describe("song trees over a temp store", () => {
  beforeAll(async () => {
    const a = await take({ title: "Night Drive", createdAt: "2026-11-01T01:00:00.000Z" });
    const b = await take({ title: "Night Drive (brighter)", parentId: a.id, createdAt: "2026-11-02T00:00:00.000Z" });
    const m = await take({ title: "Night Drive master", parentId: a.id, origin: "master", verdict: "rejected", createdAt: "2026-11-03T00:00:00.000Z" });
    const u = await take({ title: "Unjudged", verdict: "unjudged" });
    const x = await take({ title: "Archived" });
    await patchTake(x.id, { archivedAt: "2026-11-10T00:00:00.000Z" });
    const s = await take({ title: "Whoosh", kind: "sfx" });
    const p = await take({ title: "Pulled", provider: "suno", origin: "suno-return", songId: "song-1" });
    const w = await take({ title: "Cover winner", origin: "cover", provider: "local", coverId: "cov-aaaaaaaaaaaa", createdAt: "2026-11-04T00:00:00.000Z" });
    const r = await take({ title: "Cover remix", origin: "cover", provider: "suno", coverId: "cov-aaaaaaaaaaaa", createdAt: "2026-11-05T00:00:00.000Z" });
    Object.assign(ids, { a: a.id, b: b.id, m: m.id, u: u.id, x: x.id, s: s.id, p: p.id, w: w.id, r: r.id });
    writeSuno([
      clip("sc-c1", "song-1", "Pulled"),
      clip("sc-c2", "song-2", "  night   DRIVE "),
      clip("sc-c3", "song-3", "Dropped", { verdict: "drop" }),
      clip("sc-c4", "song-4", "Gone", { archivedAt: "2026-11-09T00:00:00.000Z" }),
    ]);
  });

  it("merges takes and clips, derives songs from links, and suggests by title only", async () => {
    const r = await read();
    expect(Object.keys(r.tracks).sort()).toEqual([K("a"), K("b"), K("m"), K("r"), K("w"), "clip:sc-c1", "clip:sc-c2"].sort());
    // the pulled take is its clip's track, scored and played as the take
    expect(r.tracks["clip:sc-c1"]).toMatchObject({ ref: { store: "take", id: ids["p"] }, src: `/api/sound/takes/${ids["p"]}/file`, provider: "suno" });
    expect(r.tracks["clip:sc-c2"]).toMatchObject({ ref: { store: "clip", id: "sc-c2" }, src: "https://cdn.example/song-2.mp3", verdict: "kept" });

    const night = r.songs.find((s) => s.id === `derived:${K("a")}`);
    expect(night?.root).toBe(K("a"));
    expect(night?.edges).toEqual([
      { child: K("b"), parent: K("a"), how: "version", by: "link" },
      { child: K("m"), parent: K("a"), how: "master", by: "link" },
    ]);
    const cover = r.songs.find((s) => s.id === `derived:${K("w")}`);
    expect(cover?.edges).toEqual([{ child: K("r"), parent: K("w"), how: "cover", by: "link" }]);

    const c2 = r.loose.find((l) => l.key === "clip:sc-c2");
    expect(c2?.suggestions).toEqual([{ song: `derived:${K("a")}`, parent: K("a"), how: "version", why: "same title" }]);
    expect(r.loose.find((l) => l.key === "clip:sc-c1")?.suggestions).toEqual([]);
  });

  it("refuses an unreadable sidecar by name, without throwing", async () => {
    writeFileSync(songTreesPath(), "{ not json");
    const r = await readSongTrees();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toContain("song-trees.json");
    const m = await matchTrack({ key: "clip:sc-c2", tree: `derived:${K("a")}`, parent: K("a"), how: "version", opId: "op-broken-1" });
    expect(m.ok).toBe(false);
    expect(readFileSync(songTreesPath(), "utf8")).toBe("{ not json");
    rmSync(songTreesPath());
  });

  it("matching into a derived song stores it, writes the sidecar, and records one event", async () => {
    const m = await matchTrack({ key: "clip:sc-c2", tree: `derived:${K("a")}`, parent: K("b"), how: "remake", opId: "op-match-0001" });
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    expect(m.value.tree).toMatch(/^st-[0-9a-f]{12}$/);
    const file = JSON.parse(readFileSync(songTreesPath(), "utf8"));
    expect(file.trees).toEqual([expect.objectContaining({ id: m.value.tree, title: "Night Drive" })]);
    expect(file.members[K("a")]).toMatchObject({ tree: m.value.tree, parent: null, how: null });
    expect(file.members["clip:sc-c2"]).toMatchObject({ tree: m.value.tree, parent: K("b"), how: "remake" });

    const r = await read();
    const song = r.songs.find((s) => s.id === m.value.tree);
    expect(song?.edges).toContainEqual({ child: "clip:sc-c2", parent: K("b"), how: "remake", by: "manual" });
    expect(song?.edges).toContainEqual({ child: K("b"), parent: K("a"), how: "version", by: "link" });
    expect(r.loose.some((l) => l.key === "clip:sc-c2")).toBe(false);
    expect(events("song.tree.matched").length).toBe(1);

    // replayed: the same answer, nothing new appended; a stale client naming the derived id lands in the stored tree
    const again = await matchTrack({ key: "clip:sc-c2", tree: `derived:${K("a")}`, parent: K("b"), how: "remake", opId: "op-match-0001" });
    expect(again).toEqual({ ok: true, value: { tree: m.value.tree } });
    expect(events("song.tree.matched").length).toBe(1);
  });

  it("refuses a root, an unknown key and a parent outside the song", async () => {
    const tree = (await read()).songs.find((s) => s.root === K("a"))!.id;
    const root = await matchTrack({ key: K("a"), tree: `derived:${K("w")}`, parent: K("w"), how: "version", opId: "op-root-0001" });
    expect(root.ok ? null : root.error.code).toBe("refused");
    const unknown = await matchTrack({ key: "take:nope", tree, parent: K("a"), how: "version", opId: "op-unknown-01" });
    expect(unknown.ok ? null : unknown.error.code).toBe("not-found");
    const outside = await matchTrack({ key: "clip:sc-c1", tree, parent: K("w"), how: "version", opId: "op-outside-1" });
    expect(outside.ok ? null : outside.error.code).toBe("refused");
    const unroot = await unmatchTrack({ key: K("a"), opId: "op-unroot-01" });
    expect(unroot.ok ? null : unroot.error.message).toMatch(/root/);
    expect(events("song.tree.unmatched").length).toBe(0);
  });

  it("unmatch sends a linked track back to loose and moves its children up", async () => {
    const u = await unmatchTrack({ key: K("b"), opId: "op-unmatch-01" });
    expect(u).toEqual({ ok: true, value: { key: K("b") } });
    const r = await read();
    expect(r.loose.some((l) => l.key === K("b"))).toBe(true);
    const song = r.songs.find((s) => s.root === K("a"))!;
    expect(song.edges).toContainEqual({ child: "clip:sc-c2", parent: K("a"), how: "remake", by: "manual" });
    expect(song.edges.some((e) => e.child === K("b"))).toBe(false);
    expect(JSON.parse(readFileSync(songTreesPath(), "utf8")).loose).toEqual([K("b")]);
    expect(events("song.tree.unmatched").length).toBe(1);
  });

  it("starts a new tree from a loose track", async () => {
    const n = await newSongTree({ key: "clip:sc-c1", title: "Pulled song", opId: "op-newtree-1" });
    expect(n.ok).toBe(true);
    if (!n.ok) return;
    const r = await read();
    expect(r.songs.find((s) => s.id === n.value.tree)).toMatchObject({ title: "Pulled song", root: "clip:sc-c1", edges: [] });
    expect(r.loose.some((l) => l.key === "clip:sc-c1")).toBe(false);
    expect(events("song.tree.created")).toEqual([expect.objectContaining({ data: { tree: n.value.tree, root: "clip:sc-c1" } })]);
  });

  it("scores a take track through rateTake and a clip-only track on the clip, merged", async () => {
    const t = await scoreTrack({ key: K("a"), ratings: { melody: 8 }, opId: "op-score-take1" });
    expect(t).toEqual({ ok: true, value: { ratings: { melody: 8 } } });
    expect(events("take.rated").length).toBe(1);

    const c1 = await scoreTrack({ key: "clip:sc-c2", ratings: { melody: 6 }, opId: "op-score-clip1" });
    const c2 = await scoreTrack({ key: "clip:sc-c2", ratings: { instrument_quality: 9 }, opId: "op-score-clip2" });
    expect(c1.ok && c2.ok).toBe(true);
    if (c2.ok) expect(c2.value.ratings).toEqual({ melody: 6, instrument_quality: 9 });
    expect(readSuno().clips.find((c) => c.id === "sc-c2")?.ratings).toEqual({ melody: 6, instrument_quality: 9 });
    expect((await read()).tracks["clip:sc-c2"]?.ratings).toEqual({ melody: 6, instrument_quality: 9 });
    expect(events("clip.rated").length).toBe(2);

    const bad = await scoreTrack({ key: "clip:sc-c2", ratings: { loop_seam: 5 }, opId: "op-score-bad01" });
    expect(bad.ok ? null : bad.error.code).toBe("invalid");
    expect(events("clip.rated").length).toBe(2);
  });

  it("fixture mode refuses every write", async () => {
    FLAGS.fixture = true;
    try {
      const before = readFileSync(songTreesPath(), "utf8");
      const tree = (await read()).songs.find((s) => s.root === K("a"))!.id;
      const outs = [
        await matchTrack({ key: K("b"), tree, parent: K("a"), how: "version", opId: "op-fixture-01" }),
        await newSongTree({ key: K("b"), opId: "op-fixture-02" }),
        await unmatchTrack({ key: "clip:sc-c2", opId: "op-fixture-03" }),
        await scoreTrack({ key: "clip:sc-c2", ratings: { melody: 1 }, opId: "op-fixture-04" }),
      ];
      for (const o of outs) expect(o.ok ? null : o.error.code).toBe("refused");
      expect(readFileSync(songTreesPath(), "utf8")).toBe(before);
    } finally {
      FLAGS.fixture = false;
    }
  });
});

describe("loose peers of one title (real data today: no linked takes, so no songs)", () => {
  beforeAll(() => {
    writeSuno([
      clip("sc-p1", "song-p1", "Harbor Glass", { createdAt: Date.parse("2026-10-01T00:00:00Z") }),
      clip("sc-p2", "song-p2", "harbor  glass", { createdAt: Date.parse("2026-10-05T00:00:00Z") }),
      clip("sc-p3", "song-p3", "Low Tide"),
    ]);
  });

  it("suggests a younger same-title clip under the eldest, and accepting starts the song", async () => {
    const before = await read();
    expect(before.loose.find((l) => l.key === "clip:sc-p2")?.suggestions).toEqual([{ song: "derived:clip:sc-p1", parent: "clip:sc-p1", how: "remake", why: "same title" }]);
    expect(before.loose.find((l) => l.key === "clip:sc-p1")?.suggestions).toEqual([]);
    expect(before.loose.find((l) => l.key === "clip:sc-p3")?.suggestions).toEqual([]);

    const m = await matchTrack({ key: "clip:sc-p2", tree: "derived:clip:sc-p1", parent: "clip:sc-p1", how: "remake", opId: "op-peer-0001" });
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    const after = await read();
    expect(after.songs.find((s) => s.id === m.value.tree)).toMatchObject({ root: "clip:sc-p1", edges: [{ child: "clip:sc-p2", parent: "clip:sc-p1", how: "remake", by: "manual" }] });
    expect(after.loose.some((l) => l.key === "clip:sc-p1" || l.key === "clip:sc-p2")).toBe(false);
  });
});
