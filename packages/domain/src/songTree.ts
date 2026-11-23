// A SONG TREE (spark rubric-song-trees): one song's tracks as a lineage tree - its root the first track of
// the song, every other member under a parent by HOW it came from it. A track is a sound-store take or a Suno
// clip (./track.ts TrackRef); a clip and the take pulled from it are ONE track, keyed on the clip.
//
// Stored links (a take's parentId, a cover take's coverId) place a track on read and are never written here.
// What a person decides - a new tree, a loose track put under a parent, a track sent back - is the sidecar
// file `<sound store>/song-trees.json` (lib/sound/songTrees.ts). A member's absent key means no recorded
// membership: the read derives it or calls the track loose.
//
// zod/mini (./track.ts says why).
import { array, enum as zEnum, gte, int, literal, lte, maxLength, minLength, nullable, number, optional, record, regex, strictObject, string, trim, union } from "zod/mini";

import { parseAt } from "./door.ts";
import type { Result } from "./errors.ts";

export const TRACK_HOWS = ["version", "master", "cover", "remake"] as const;
/** How a member came from its parent. */
export type TrackHow = (typeof TRACK_HOWS)[number];

/** `take:<id>` or `clip:<id>`; a clip with a pulled take keys on the clip. */
export type TrackKey = `take:${string}` | `clip:${string}`;
export const TRACK_KEY = /^(take|clip):[A-Za-z0-9_-]{1,80}$/;
export const SONG_TREE_ID = /^st-[0-9a-f]{12}$/;
/** An op id (the client mints one per write; the kernel event is keyed on it). */
const OP_ID = /^[A-Za-z0-9_-]{8,64}$/;

export const trackKeyOf = (ref: { readonly store: "take" | "clip"; readonly id: string }): TrackKey => `${ref.store}:${ref.id}` as TrackKey;

// --- the sidecar ---

export type SongTreeRecord = { readonly id: string; readonly title: string; readonly createdAt: string };
/** parent and how are both null on a tree's root, both set on every other member. */
export type SongTreeMember = { readonly tree: string; readonly parent: TrackKey | null; readonly how: TrackHow | null; readonly at: string };
/** `loose` (WP1, additive): tracks a person sent back to loose whose stored link (parentId, coverId) would otherwise
 *  place them again on the next read - the link is cut, the track is loose until matched. Omitted when empty. */
export type SongTreeFile = {
  readonly version: 1;
  readonly trees: readonly SongTreeRecord[];
  readonly members: Readonly<Record<TrackKey, SongTreeMember>>;
  readonly loose?: readonly TrackKey[];
};

export const EMPTY_SONG_TREES: SongTreeFile = { version: 1, trees: [], members: {} };

const key = string().check(regex(TRACK_KEY, "a track key is take:<id> or clip:<id>"));
const treeId = string().check(regex(SONG_TREE_ID, "a song tree id is st- and 12 hex"));
const how = zEnum(TRACK_HOWS);
const opId = string().check(regex(OP_ID, "an op id is 8-64 letters, digits, _ or -"));

export const songTreeFileSchema = strictObject({
  version: literal(1),
  trees: array(strictObject({ id: treeId, title: string().check(trim(), minLength(1), maxLength(80)), createdAt: string() })),
  members: record(key, strictObject({ tree: treeId, parent: nullable(key), how: nullable(how), at: string() })),
  loose: optional(array(key)),
});

// --- the acts' inputs ---

export type MatchInput = { readonly key: TrackKey; readonly tree: string; readonly parent: TrackKey; readonly how: TrackHow; readonly opId: string };
export type NewTreeInput = { readonly key: TrackKey; readonly title?: string; readonly opId: string };
export type UnmatchInput = { readonly key: TrackKey; readonly opId: string };
export type ScoreTrackInput = { readonly key: TrackKey; readonly ratings: Readonly<Record<string, number | null>>; readonly opId: string };

/** A tree id a person may name: a sidecar tree, or a derived one (`derived:<root key>`). */
const anyTree = union([treeId, string().check(regex(/^derived:(take|clip):[A-Za-z0-9_-]{1,80}$/, "a derived tree is derived:<root key>"))]);

export const matchInputSchema = strictObject({ key, tree: anyTree, parent: key, how, opId });
export const newTreeInputSchema = strictObject({ key, title: optional(string().check(trim(), minLength(1), maxLength(80))), opId });
export const unmatchInputSchema = strictObject({ key, opId });
export const scoreTrackInputSchema = strictObject({
  key,
  ratings: record(string().check(minLength(1), maxLength(40)), nullable(number().check(int(), gte(1), lte(10)))),
  opId,
});

export const parseMatchInput = (v: unknown): Result<MatchInput> => parseAt("song tree match", matchInputSchema, v) as Result<MatchInput>;
export const parseNewTreeInput = (v: unknown): Result<NewTreeInput> => parseAt("song tree new", newTreeInputSchema, v) as Result<NewTreeInput>;
export const parseUnmatchInput = (v: unknown): Result<UnmatchInput> => parseAt("song tree unmatch", unmatchInputSchema, v) as Result<UnmatchInput>;
export const parseScoreTrackInput = (v: unknown): Result<ScoreTrackInput> => parseAt("track score", scoreTrackInputSchema, v) as Result<ScoreTrackInput>;
export const parseSongTreeFile = (v: unknown): Result<SongTreeFile> => parseAt("song-trees.json", songTreeFileSchema, v) as Result<SongTreeFile>;
