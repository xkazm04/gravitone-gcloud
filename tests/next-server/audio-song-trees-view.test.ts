// THE MUSIC RUBRIC'S SONG TREES, CLIENT SIDE OF THE WIRE (spark rubric-song-trees WP2):
//   - the store's read (lib/sound/songTrees.ts SongTreeRead) becomes the view the outline draws
//     (app/(studio)/audio/_insight/trees/fromRead.ts): a track keyed on its TrackKey, shaped as RubricCard's take,
//     its rubric read over the three music dimensions;
//   - the placement rule (trees/place.ts, wave 2): only a FULLY scored track rates its song or is its pick - a
//     10 on one dimension of three does not beat a fully scored 6, and a song with no fully scored track reads
//     "-" and sorts after every rated song;
//   - the optimistic ops (trees/edits.ts): a root is refused locally, a track sent back keeps the suggestions the
//     read gave it, and a new tree's drawn id crosses @gt/domain/songTree's door.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseMatchInput, SONG_TREE_ID, type TrackKey } from "@gt/domain/songTree";

import type { SongTrack, SongTreeRead } from "../../lib/sound/songTrees.ts";
import { applyOp, editsOf, newSongId, refusalOf } from "../../app/(studio)/audio/_insight/trees/edits.ts";
import { songTreeViewOf, treeTrackOf } from "../../app/(studio)/audio/_insight/trees/fromRead.ts";
import { place } from "../../app/(studio)/audio/_insight/trees/place.ts";
import { durWord } from "../../app/(studio)/audio/_insight/trees/outline/rows.ts";
import { planTitleGroups } from "../../lib/sound/songTrees/group.ts";

const track = (id: string, ratings: Record<string, number | null>, over: Partial<SongTrack> = {}): SongTrack => ({
  key: `clip:${id}`,
  ref: { store: "clip", id },
  title: "harbor glass",
  provider: "suno",
  verdict: "kept",
  genre: "dream pop",
  createdAt: `2026-10-0${id.length % 9}T10:00:00.000Z`,
  durationS: 180,
  src: `/audio/${id}.mp3`,
  sunoUrl: `https://suno.com/song/${id}`,
  ratings,
  ...over,
});

const FULL = { melody: 6, instrument_choice: 6, instrument_quality: 6 };

describe("songTreeViewOf - the store's read as the outline's view", () => {
  it("keys each track on its TrackKey and reads its rubric over the three music dimensions", () => {
    const t = treeTrackOf(track("a1", { melody: 8 }));
    expect(t.id).toBe("clip:a1");
    expect(t.key).toBe("clip:a1");
    expect(t.ref).toEqual({ store: "clip", id: "a1" });
    expect(t.rubric.of).toBe(3);
    expect(t.rubric.scored).toBe(1);
    expect(t.rubric.dims.map((d) => d.dim)).toEqual(["melody", "instrument_choice", "instrument_quality"]);
    expect(t.brief.missed).toBe(0);
  });

  it("carries songs, edges and loose suggestions across unchanged", () => {
    const read: SongTreeRead = {
      tracks: { "clip:r": track("r", {}), "clip:c": track("c", {}), "clip:l": track("l", {}) },
      songs: [{ id: "derived:clip:r", title: "harbor glass", genre: null, root: "clip:r", edges: [{ child: "clip:c", parent: "clip:r", how: "cover", by: "link" }] }],
      loose: [{ key: "clip:l", suggestions: [{ song: "derived:clip:r", parent: "clip:r", how: "version", why: "same title" }] }],
    };
    const v = songTreeViewOf(read);
    expect(Object.keys(v.tracks).sort()).toEqual(["clip:c", "clip:l", "clip:r"]);
    expect(v.songs[0]?.edges).toEqual([{ child: "clip:c", parent: "clip:r", how: "cover", by: "link" }]);
    expect(v.loose[0]?.suggestions[0]).toEqual({ song: "derived:clip:r", parent: "clip:r", how: "version", why: "same title" });
  });
});

describe("place - only a fully scored track rates its song", () => {
  const read: SongTreeRead = {
    tracks: {
      "clip:root": track("root", { melody: 10 }),
      "clip:full": track("full", FULL),
      "clip:solo": track("solo", { melody: 10 }, { title: "low tide" }),
    },
    songs: [
      { id: "st-000000000001", title: "harbor glass", genre: null, root: "clip:root", edges: [{ child: "clip:full", parent: "clip:root", how: "version", by: "link" }] },
      { id: "st-000000000002", title: "low tide", genre: null, root: "clip:solo", edges: [] },
    ],
    loose: [],
  };
  const placed = place(songTreeViewOf(read), new Map());

  it("a 1/3-scored 10 is not the pick; the fully scored 6 is, and rates the song", () => {
    const harbor = placed.songs.find((s) => s.song.id === "st-000000000001");
    expect(harbor?.pick).toBe("clip:full");
    expect(harbor?.rating).toBe(6);
    expect(harbor?.scored).toBe(1);
  });

  it("a song with no fully scored track reads null and sorts after the rated songs", () => {
    expect(placed.songs.map((s) => s.song.id)).toEqual(["st-000000000001", "st-000000000002"]);
    expect(placed.songs[1]?.rating).toBeNull();
    expect(placed.songs[1]?.pick).toBeNull();
  });

  it("every node carries the song it is drawn in", () => {
    expect(placed.songs[0]?.tree.song).toBe("st-000000000001");
    expect(placed.songs[0]?.tree.children[0]?.song).toBe("st-000000000001");
  });
});

describe("edits - the optimistic ops the outline draws", () => {
  const view = songTreeViewOf({
    tracks: { "clip:r": track("r", {}), "clip:c": track("c", {}), "clip:l": track("l", {}) },
    songs: [{ id: "st-00000000000a", title: "harbor glass", genre: null, root: "clip:r", edges: [{ child: "clip:c", parent: "clip:r", how: "cover", by: "link" }] }],
    loose: [{ key: "clip:l", suggestions: [{ song: "st-00000000000a", parent: "clip:r", how: "remake", why: "same title" }] }],
  });
  const served = editsOf(view, []);

  it("refuses a root locally, matched or sent back", () => {
    expect(refusalOf(served, { kind: "unmatch", key: "clip:r" })).toMatch(/root/);
    expect(refusalOf(served, { kind: "match", key: "clip:r", song: "st-00000000000a", parent: "clip:c", how: "version" })).toMatch(/root/);
    expect(applyOp(view, served, { kind: "unmatch", key: "clip:r" })).toBe(served);
  });

  it("a track matched and sent back keeps the suggestions the read gave it", () => {
    const back = editsOf(view, [
      { kind: "match", key: "clip:l", song: "st-00000000000a", parent: "clip:r", how: "remake" },
      { kind: "unmatch", key: "clip:l" },
    ]);
    expect(back.loose.find((l) => l.key === "clip:l")?.suggestions).toEqual([{ song: "st-00000000000a", parent: "clip:r", how: "remake", why: "same title" }]);
  });

  it("a track placed when read, sent back, is suggested its same-title song", () => {
    const back = editsOf(view, [{ kind: "unmatch", key: "clip:c" }]);
    expect(back.loose.find((l) => l.key === "clip:c")?.suggestions.map((s) => s.song)).toEqual(["st-00000000000a"]);
  });

  it("a suggestion naming a loose peer's song not stored yet starts it, rooted at the peer", () => {
    const pair = songTreeViewOf({
      tracks: { "clip:p": track("p", {}), "clip:q": track("q", {}) },
      songs: [],
      loose: [
        { key: "clip:p", suggestions: [{ song: "derived:clip:q", parent: "clip:q", how: "remake", why: "same title" }] },
        { key: "clip:q", suggestions: [{ song: "derived:clip:p", parent: "clip:p", how: "remake", why: "same title" }] },
      ],
    });
    const op = { kind: "match", key: "clip:p", song: "derived:clip:q", parent: "clip:q", how: "remake" } as const;
    expect(refusalOf(editsOf(pair, []), op)).toBeNull();
    expect(refusalOf(editsOf(pair, []), { ...op, parent: "clip:p" })).not.toBeNull();
    const e = editsOf(pair, [op]);
    expect(e.loose).toEqual([]);
    expect(e.songs).toEqual([{ id: "derived:clip:q", title: "harbor glass", genre: "dream pop", root: "clip:q", edges: [{ child: "clip:p", parent: "clip:q", how: "remake", by: "manual" }] }]);
  });

  it("a placed track dragged elsewhere moves with its branch, and never under its own branch", () => {
    const deep = songTreeViewOf({
      tracks: { "clip:r": track("r", {}), "clip:a": track("a", {}), "clip:b": track("b", {}), "clip:s": track("s", {}) },
      songs: [
        { id: "st-00000000000a", title: "harbor glass", genre: null, root: "clip:r", edges: [{ child: "clip:a", parent: "clip:r", how: "version", by: "link" }, { child: "clip:b", parent: "clip:a", how: "cover", by: "manual" }] },
        { id: "st-00000000000b", title: "other", genre: null, root: "clip:s", edges: [] },
      ],
      loose: [],
    });
    const e0 = editsOf(deep, []);
    expect(refusalOf(e0, { kind: "match", key: "clip:a", song: "st-00000000000a", parent: "clip:b", how: "version" })).toMatch(/own branch/);
    const moved = editsOf(deep, [{ kind: "match", key: "clip:a", song: "st-00000000000b", parent: "clip:s", how: "remake" }]);
    expect(moved.songs[0]?.edges).toEqual([]);
    expect(moved.songs[1]?.edges).toEqual([
      { child: "clip:a", parent: "clip:s", how: "remake", by: "manual" },
      { child: "clip:b", parent: "clip:a", how: "cover", by: "manual" },
    ]);
  });

  it("a new tree's drawn id is a stored id the match door accepts", () => {
    const id = newSongId("clip:l");
    expect(id).toMatch(SONG_TREE_ID);
    expect(newSongId("clip:l")).toBe(id);
    expect(parseMatchInput({ key: "clip:c", tree: id, parent: "clip:l", how: "version", opId: "abcdefgh12" }).ok).toBe(true);
  });
});

describe("durWord - a length to the second", () => {
  it("rounds a measured length instead of printing its float", () => {
    expect(durWord(119.959999999999994)).toBe("2:00");
    expect(durWord(65.4)).toBe("1:05");
    expect(durWord(0)).toBe("0:00");
    expect(durWord(null)).toBe("—");
  });
});

describe("planTitleGroups - same title, one song", () => {
  const t = (id: string, title: string, at: string) => track(id, {}, { title, createdAt: at });
  it("files loose namesakes under the song rooted at the title, else starts one at the eldest; untitled groups nothing", () => {
    const read: SongTreeRead = {
      tracks: {
        "clip:r": t("r", "Harbor Glass", "2026-10-01T00:00:00.000Z"),
        "clip:h": t("h", "harbor  glass", "2026-10-05T00:00:00.000Z"),
        "clip:x": t("x", "Night Bus", "2026-10-09T00:00:00.000Z"),
        "clip:y": t("y", "Night Bus", "2026-10-02T00:00:00.000Z"),
        "clip:z": t("z", "Night Bus", "2026-10-03T00:00:00.000Z"),
        "clip:u": t("u", "Untitled", "2026-10-01T00:00:00.000Z"),
        "clip:v": t("v", "Untitled", "2026-10-02T00:00:00.000Z"),
        "clip:o": t("o", "Only One", "2026-10-02T00:00:00.000Z"),
      },
      songs: [{ id: "st-00000000000a", title: "Harbor Glass", genre: null, root: "clip:r", edges: [] }],
      loose: ["clip:h", "clip:x", "clip:y", "clip:z", "clip:u", "clip:v", "clip:o"].map((key) => ({ key: key as TrackKey, suggestions: [] })),
    };
    const plan = planTitleGroups(read);
    expect(plan.titles).toBe(2);
    expect(plan.steps).toEqual([
      { kind: "match", key: "clip:h", song: "st-00000000000a", parent: "clip:r", title: "harbor  glass" },
      { kind: "new", key: "clip:y", title: "Night Bus" },
      { kind: "match", key: "clip:z", song: "new:clip:y", parent: "clip:y", title: "Night Bus" },
      { kind: "match", key: "clip:x", song: "new:clip:y", parent: "clip:y", title: "Night Bus" },
    ]);
  });
});
