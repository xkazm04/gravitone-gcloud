import { describe, expect, it } from "vitest";

import type { ScoutGraph } from "@gt/domain/scoutGraph";

import type { CanvasSong, CanvasView } from "../../app/(studio)/scout/canvas/_port/contract.ts";
import { buildScene } from "../../app/(studio)/scout/canvas/_canvas/scene/index.ts";
import { houseGenres, mss, SONG_UNGENRED_RIVER, songItemId, songRiverKey } from "../../app/(studio)/scout/canvas/_canvas/scene/songs.ts";
import { laneOf, pipeOf } from "../../app/(studio)/scout/canvas/_canvas/lanes/model.ts";

// The kept Suno songs on the canvas (spark song-genre-and-mp3 WP-A2): one river per house genre in the Songs basin, the
// ungenred on one river that exists only while one is ungenred, every song at Mastering waiting. Rows are a local
// constant: the fixture side's songs are WP-A1's.

const graph: ScoutGraph = { builtAt: "t", nodes: [], edges: [], groups: [], nights: 0, batches: 0, open: {}, paused: [] };
const view = (songs: readonly CanvasSong[]): CanvasView => ({
  graph, channels: [], media: {}, notes: [], goal: { text: "", targets: [] }, audio: {}, slots: [], today: "2026-11-21",
  caps: { verdicts: true, notes: true, steer: true, audio: true, dispatch: false }, refusals: {}, songs,
});
let n = 0;
const song = (genre: string | null, extra: Partial<CanvasSong> = {}): CanvasSong => {
  n++;
  const hex = n.toString(16).padStart(10, "0");
  return { clipId: `sc-${hex}`, songId: `u-${hex}`, title: `Song ${n}`, url: `https://suno.com/song/u-${hex}`, imageUrl: null, durationS: 185, model: "v5", createdAt: Date.UTC(2026, 10, 1), style: "dark synth, 120 bpm", takeId: null, genre, ...extra };
};

describe("songs on the canvas", () => {
  it("files each song on its house genre's river in the Songs basin, counts equal to the input", () => {
    const songs = [song("synthwave"), song("synthwave"), song("lo-fi"), song("synthwave", { takeId: "tk-1" })];
    const s = buildScene(view(songs));
    const synth = s.riverBy.get(songRiverKey("synthwave"));
    const lofi = s.riverBy.get(songRiverKey("lo-fi"));
    expect(synth?.basin).toBe("song");
    expect(synth?.name).toBe("synthwave");
    expect(synth?.items.length).toBe(3);
    expect(lofi?.items.length).toBe(1);
    expect(laneOf(synth!).n).toBe(3);
    expect(laneOf(lofi!).n).toBe(1);
    expect(s.riverBy.has(SONG_UNGENRED_RIVER)).toBe(false);
    const songRivers = s.rivers.filter((r) => r.key.startsWith("song:genre:"));
    expect(songRivers.reduce((k, r) => k + r.items.length, 0)).toBe(songs.length);
    for (const sg of songs) expect(s.itemBy.get(songItemId(sg))?.song).toBe(sg);
  });

  it("stands every song past Take picked with Mastering waiting, an attached take included", () => {
    const s = buildScene(view([song("ambient"), song("ambient", { takeId: "tk-2" })]));
    const lane = laneOf(s.riverBy.get(songRiverKey("ambient"))!);
    const by = new Map(lane.segs.map((g) => [g.station.id, g]));
    expect(by.get("pick")).toMatchObject({ passed: 2, tone: "emerald" });
    expect(by.get("master")).toMatchObject({ waiting: 2, passed: 0, tone: "amber" });
    expect(by.get("timeline")).toMatchObject({ passed: 0, waiting: 0 });
    for (const it of lane.river.items) {
      expect(it.state).toBe("made");
      expect(it.node).toBeNull();
    }
    expect(pipeOf(lane.river.items[1]!).sub).toBe("v5 · 3:05 · take filed");
  });

  it("draws the No genre river only while a song is ungenred", () => {
    const s = buildScene(view([song(null), song("rock")]));
    const none = s.riverBy.get(SONG_UNGENRED_RIVER);
    expect(none?.name).toBe("No genre");
    expect(none?.items.length).toBe(1);
    expect(buildScene(view([])).rivers.some((r) => r.key.startsWith("song:genre:") || r.key === SONG_UNGENRED_RIVER)).toBe(false);
  });

  it("lists the house genres in use by name, and a length as m:ss", () => {
    expect(houseGenres([song("rock"), song(null), song("ambient"), song("rock")])).toEqual(["ambient", "rock"]);
    expect(mss(65)).toBe("1:05");
    expect(mss(0)).toBe("0:00");
  });
});
