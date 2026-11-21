// THE KEPT SUNO SONGS ON THE MAP (spark song-genre-and-mp3) - pure. A kept song (lib/suno songsAwaitingMaster, read
// through the canvas port) is a lot in the Songs basin, on one river per house genre (the clip's lane), the ungenred on
// one "No genre" river. Every one stands at the same place on the song family's road (pipelines.ts FAMILIES.song): its
// take was picked, and Mastering waits on the operator - so its state is `made`, read the way ./reels.ts reads a stop
// that waits. An attached mp3 (`takeId`) does not move it: the take is filed, Mastering has still not run.
//
// The songs are decided nowhere on the canvas (no scout packet holds them): ./tally.ts files no weir for one.

import type { CanvasSong } from "../../_port/contract.ts";
import type { ItemState } from "../tables.ts";

export type SongPlace = { readonly si: number; readonly state: ItemState; readonly x: number };

/** Stage column 1 (a take is ground, not yet a plan); `x` is the Mastering station's longitude (FAMILIES.song). */
export const SONG_PLACE: SongPlace = { si: 1, state: "made", x: 2.1 };

export const songItemId = (s: Pick<CanvasSong, "clipId">): string => `song:${s.clipId}`;

export const SONG_UNGENRED_RIVER = "song:ungenred";
export const SONG_UNGENRED_NAME = "No genre";

/** The river a song flows in: its house genre's, or the ungenred one. */
export const songRiverKey = (genre: string | null): string => (genre === null ? SONG_UNGENRED_RIVER : `song:genre:${genre}`);
export const songRiverName = (genre: string | null): string => genre ?? SONG_UNGENRED_NAME;

/** The house genres the songs hold, by name. */
export const houseGenres = (songs: readonly Pick<CanvasSong, "genre">[]): string[] =>
  [...new Set(songs.map((s) => s.genre).filter((g): g is string => g !== null))].sort((a, b) => a.localeCompare(b));

/** A duration as m:ss. */
export const mss = (seconds: number): string => {
  const t = Math.max(0, Math.round(seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

/** A song's line in its lane: the model, its length, its release genre. */
export const songSub = (s: CanvasSong): string =>
  [s.model, s.durationS === null ? undefined : mss(s.durationS), s.releaseGenre, s.takeId === null ? undefined : "take filed"].filter((x): x is string => x !== undefined && x !== "").join(" · ");

/** A song's day (created, UTC). */
export const songDay = (s: Pick<CanvasSong, "createdAt">): string => {
  const d = new Date(s.createdAt);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};
