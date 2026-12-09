// A TRACK, AS A PERSON EDITS IT (spark audio-compose-unify WP3a): one neutral shape over the two stores a
// finished piece of music can sit in - a sound-store take (lib/sound/types.ts SoundTake) or a Suno clip
// (lib/suno/types.ts SunoClip). A clip and the take pulled from it are ONE track: lib/sound/trackFacts.ts
// reads, writes, archives and restores them together.
//
// The facts are what a track IS, recorded - never a verdict (keep / reject stay the Board's), never a render.
// Absent is an omitted key, never null or "". A patch's null clears a key; `title` cannot be cleared.
//
// zod/mini, not classic zod: a client editor may validate with the same schema, and the client-closure gate
// (tests/next-gates/client-closure.test.ts) keeps classic zod out of the browser.

import { enum as zEnum, literal, maxLength, minLength, nullable, optional, regex, strictObject, string, trim, union } from "zod/mini";

import { parseAt } from "./door.ts";
import type { Result } from "./errors.ts";
import { GENRES, type Genre } from "./release.ts";

export const TRACK_STORES = ["take", "clip"] as const;
export type TrackStore = (typeof TRACK_STORES)[number];

export type TrackRef = { readonly store: "take" | "clip"; readonly id: string };

export type TrackFacts = {
  readonly title: string;
  readonly style?: string;
  readonly structure?: string;
  readonly houseGenre?: string;
  readonly releaseGenre?: Genre;
  /** Where the song lives on suno.com (https://suno.com/song/<id>): a clip's own url, or the link a person (or the
   *  backfill, pipeline/suno-link-backfill.mts) recorded on a take. */
  readonly sunoUrl?: string;
  /** The link is a Suno clip's own (the track is, or was pulled from, that clip): it is read, never patched. */
  readonly sunoUrlFixed?: true;
};

/** A key set to null clears it; an omitted key is left as it is. */
export type TrackFactsPatch = {
  readonly title?: string;
  readonly style?: string | null;
  readonly structure?: string | null;
  readonly houseGenre?: string | null;
  readonly releaseGenre?: Genre | null;
  readonly sunoUrl?: string | null;
};

/** One archived track, as the archived view lists it. A take and its clip list once, as the take. */
export type ArchivedTrack = { readonly ref: TrackRef; readonly title: string; readonly archivedAt: string };

/** Suno v6's style box (lib/sound/suno/store.ts STYLE_MAX), its lyrics box as the atlas holds a structure
 *  (lib/sound/suno/atlas.ts STRUCTURE_MAX), Suno's title, and the canvas's house-genre rule. */
export const TRACK_LIMITS = { title: 80, style: 1000, structure: 5000, houseGenreMin: 1, houseGenreMax: 40, sunoUrl: 200 } as const;

/** A suno.com song page or its short share link; a query (`?sh=...`) is kept. */
export const SUNO_URL = /^https:\/\/(www\.)?suno\.com\/(song|s)\/[A-Za-z0-9_-]{4,64}\/?(\?[^\s]*)?$/;

/** The sound store's id shape (lib/sound/store.ts ID_RE). */
const TRACK_ID = /^[A-Za-z0-9_-]{1,80}$/;

const text = (max: number) => string().check(trim(), minLength(1), maxLength(max));

export const trackRefSchema = strictObject({
  store: union([literal("take"), literal("clip")]),
  id: string().check(regex(TRACK_ID, "a track id is 1-80 letters, digits, _ or -")),
});

export const trackFactsPatchSchema = strictObject({
  title: optional(text(TRACK_LIMITS.title)),
  style: optional(nullable(text(TRACK_LIMITS.style))),
  structure: optional(nullable(text(TRACK_LIMITS.structure))),
  houseGenre: optional(nullable(string().check(trim(), minLength(TRACK_LIMITS.houseGenreMin), maxLength(TRACK_LIMITS.houseGenreMax)))),
  releaseGenre: optional(nullable(zEnum(GENRES))),
  sunoUrl: optional(nullable(string().check(trim(), maxLength(TRACK_LIMITS.sunoUrl), regex(SUNO_URL, "a Suno link is https://suno.com/song/<id> or https://suno.com/s/<id>")))),
});

export function parseTrackRef(input: unknown): Result<TrackRef> {
  return parseAt("track ref", trackRefSchema, input);
}

export function parseTrackFactsPatch(input: unknown): Result<TrackFactsPatch> {
  return parseAt("track facts", trackFactsPatchSchema, input);
}

/** A release genre as stored (a free string on a clip), held to GENRES; anything else reads as absent. */
export const releaseGenreOf = (v: unknown): Genre | undefined => GENRES.find((g) => g === v);
