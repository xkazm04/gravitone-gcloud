import "server-only";

// THE FIXTURE SONGS (spark song-genre-and-mp3) - six kept Suno songs waiting at Mastering across three house
// genres, held in memory for the life of the dev server. A genre edit moves a row; an attach succeeds for any
// path ending in .mp3 (a fake take id) and refuses everything else in the real side's own words
// (lib/sound/suno/songActs.ts SONG_SENTENCES), so the canvas reads the same refusals on both sides.

import { err, ok } from "@gt/domain/errors";
import { parseTrackFactsPatch, releaseGenreOf, type TrackFacts, type TrackFactsPatch } from "@gt/domain/track";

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
/** Spark audio-compose-unify WP3b: what the row does not hold (a structure), and the songs a Delete hid. */
const structures = new Map<string, string>();
const archived = new Set<string>();

const byGenre = (a: CanvasSong, b: CanvasSong): number => (a.genre ?? "￿").localeCompare(b.genre ?? "￿") || b.createdAt - a.createdAt;

/** A song's facts as lib/sound/trackFacts.ts reads a clip's: absent is an omitted key. */
function factsOf(s: CanvasSong): TrackFacts {
  const structure = structures.get(s.clipId);
  const release = releaseGenreOf(s.releaseGenre);
  return { title: s.title, ...(s.style.trim() !== "" ? { style: s.style } : {}), ...(structure !== undefined ? { structure } : {}), ...(s.genre !== null ? { houseGenre: s.genre } : {}), ...(release !== undefined ? { releaseGenre: release } : {}) };
}

function patched(s: CanvasSong, p: TrackFactsPatch): CanvasSong {
  if (p.structure === null) structures.delete(s.clipId);
  else if (p.structure !== undefined) structures.set(s.clipId, p.structure);
  const { releaseGenre: _was, ...rest } = s;
  const release = p.releaseGenre === undefined ? s.releaseGenre : (p.releaseGenre ?? undefined);
  return {
    ...rest,
    ...(p.title !== undefined ? { title: p.title } : {}),
    ...(p.style !== undefined ? { style: p.style ?? "" } : {}),
    ...(p.houseGenre !== undefined ? { genre: p.houseGenre } : {}),
    ...(release !== undefined ? { releaseGenre: release } : {}),
  };
}

const live = (): CanvasSong[] => songs.filter((s) => !archived.has(s.clipId));

export const fixtureSongs: Pick<ServerCanvas, "songs" | "songGenre" | "songAttach" | "songFacts" | "songSave" | "songArchive" | "songRestore"> = {
  songs: async () => ok(live().sort(byGenre)),
  songFacts: async ({ clipId }) => {
    const at = songs.find((s) => s.clipId === clipId);
    if (at === undefined) return err("not-found", SONG_SENTENCES.noClip(clipId));
    return ok({ facts: factsOf(at), houseGenres: [...new Set(live().flatMap((s) => (s.genre === null ? [] : [s.genre])))].sort((a, b) => a.localeCompare(b)) });
  },
  songSave: async ({ clipId, patch }) => {
    const p = parseTrackFactsPatch(patch);
    if (!p.ok) return p;
    const at = songs.find((s) => s.clipId === clipId);
    if (at === undefined) return err("not-found", SONG_SENTENCES.noClip(clipId));
    const next = patched(at, p.value);
    songs = songs.map((s) => (s.clipId === clipId ? next : s));
    return ok({ facts: factsOf(next), song: archived.has(clipId) ? null : next });
  },
  songArchive: async ({ clipId }) => {
    if (!songs.some((s) => s.clipId === clipId)) return err("not-found", SONG_SENTENCES.noClip(clipId));
    archived.add(clipId);
    return ok({ clipId });
  },
  songRestore: async ({ clipId }) => {
    if (!songs.some((s) => s.clipId === clipId)) return err("not-found", SONG_SENTENCES.noClip(clipId));
    archived.delete(clipId);
    return ok({ clipId });
  },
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
