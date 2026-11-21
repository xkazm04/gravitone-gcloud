import "server-only";

// THE FIXTURE SONGS (spark song-genre-and-mp3) - six kept Suno songs waiting at Mastering across three house
// genres, held in memory for the life of the dev server. A genre edit moves a row; an attach succeeds for any
// path ending in .mp3 (a fake take id) and refuses everything else in the real side's own words
// (lib/sound/suno/songActs.ts SONG_SENTENCES), so the canvas reads the same refusals on both sides.

import { err, ok } from "@gt/domain/errors";

import { SONG_SENTENCES } from "../../../../../lib/sound/suno/songActs.ts";
import type { CanvasSong } from "./contract.ts";
import type { ServerCanvas } from "./port.ts";

const T0 = Date.parse("2026-11-19T22:00:00.000Z");

const song = (n: number, title: string, genre: string, releaseGenre: string, style: string, extra: Partial<CanvasSong> = {}): CanvasSong => {
  const songId = `0f1a2b3c-4d5e-4f60-8a7b-${String(n).padStart(12, "0")}`;
  return {
    clipId: `sc-f0000000${String(n).padStart(2, "0")}`,
    songId,
    title,
    url: `https://suno.com/song/${songId}`,
    imageUrl: null,
    durationS: 150 + n * 11,
    model: "v6",
    createdAt: T0 - n * 3_600_000,
    style,
    releaseGenre,
    takeId: null,
    genre,
    ...extra,
  };
};

const SEED: readonly CanvasSong[] = [
  song(1, "Metallic Ticks", "Trip-Hop", "Electronic", "trip-hop, dusty breakbeat, 84 bpm, vinyl crackle, muted rhodes, upright bass", { takeId: "t-fx-0", tags: ["downtempo"] }),
  song(2, "Low Tide Radio", "Trip-Hop", "Electronic", "trip-hop, smoky female vocals, slow swung drums, minor-key strings", {
    lyrics: "[Verse]\nThe radio hums the harbour to sleep\nStatic on the water, salt in the reel",
  }),
  song(3, "Pressure Gauge", "Neurofunk", "Electronic", "neurofunk, 174 bpm, reese bass, tight rolling breaks, dark pads", { tags: ["drum and bass"] }),
  song(4, "Coil Whine", "Neurofunk", "Electronic", "neurofunk, mechanical bass growls, half-time switch, metallic snares"),
  song(5, "The Long Survey", "Cinematic Score", "Soundtrack", "cinematic score, slow brass swells, taiko, wide string ostinato", { brief: "an expedition crossing an ice field" }),
  song(6, "Last Light Over Kiruna", "Cinematic Score", "Soundtrack", "cinematic score, solo cello, felt piano, distant choir, 60 bpm"),
];

let songs: CanvasSong[] = SEED.map((s) => ({ ...s }));
let takes = 0;

const byGenre = (a: CanvasSong, b: CanvasSong): number => (a.genre ?? "￿").localeCompare(b.genre ?? "￿") || b.createdAt - a.createdAt;

export const fixtureSongs: Pick<ServerCanvas, "songs" | "songGenre" | "songAttach"> = {
  songs: async () => ok([...songs].sort(byGenre)),
  songGenre: async (input) => {
    const at = songs.find((s) => s.clipId === input.clipId);
    if (at === undefined) return err("not-found", SONG_SENTENCES.noClip(input.clipId));
    const next: CanvasSong = { ...at, genre: input.genre.trim(), releaseGenre: input.releaseGenre };
    songs = songs.map((s) => (s.clipId === input.clipId ? next : s));
    return ok({ song: next });
  },
  songAttach: async (input) => {
    if (!/\.mp3$/i.test(input.path.trim())) return err("invalid", SONG_SENTENCES.badExt(input.path.trim()));
    const at = songs.find((s) => s.clipId === input.clipId);
    if (at === undefined) return err("not-found", SONG_SENTENCES.noClip(input.clipId));
    if (at.takeId !== null) return err("conflict", SONG_SENTENCES.attached(at.takeId));
    const next: CanvasSong = { ...at, takeId: `t-fx-${++takes}` };
    songs = songs.map((s) => (s.clipId === input.clipId ? next : s));
    return ok({ song: next });
  },
};
