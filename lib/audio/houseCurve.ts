import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";

import type { MasterReferenceRecord } from "@gt/domain/audio.master";

import { isArchived } from "../sound/archive.ts";
import { filePathAbs, readTakes, storeRoot } from "../sound/store.ts";
import { readTrackFacts } from "../sound/trackFacts.ts";
import type { SoundTake } from "../sound/types.ts";

// WHAT TONE-1 AIMS A TAKE AT (spark audio-compose-unify S2) - server-only (node:fs, through the sound store).
// The take's house genre (lib/sound/trackFacts.ts: a take's first genre term, else its Suno clip's genre lane), and
// every OTHER kept take in that genre whose audio is on this box: at least HOUSE_MIN of them and the master aims at
// their mean 1/3-octave shape (pipeline/audio/master_tone.py reference_shape); fewer, or no genre, and it aims at the
// recipe's own curve, the Misu Vol 2 album shape - the reason said, never a silent fallback.
//
// NOT A REFERENCE: the take itself and its own versions (a parent's sound would pull the song toward itself), an
// archived take (deleted by a person), a master (a mastered song is the EQ's output, not its taste), a take with no
// file (a backfilled Suno song is a link, not bytes). The curve is cached per sorted take-id set in the sound store's
// own directory (`<SOUND_STORE_DIR>/master-curves/<hash>.json`): a new kept song in the genre is a new set, a new file.

/** How many kept local files a house genre needs before its average is the reference. */
export const HOUSE_MIN = 3;

export type HouseReference = {
  readonly reference: MasterReferenceRecord;
  /** Absolute paths of the reference files, in take-id order; empty for Misu. */
  readonly files: readonly string[];
  readonly takeIds: readonly string[];
  /** Where the sidecar caches the curve; null for Misu (its curve is a file in the repo). */
  readonly cache: string | null;
};

const MISU = (reason: "no house genre" | "under three local files"): HouseReference => ({ reference: { kind: "misu", reason }, files: [], takeIds: [], cache: null });

const norm = (g: string): string => g.normalize("NFC").trim().toLowerCase();

/** The cache file for one reference set: a digest of the sorted take ids. */
export function curveCachePath(takeIds: readonly string[]): string {
  const key = createHash("sha256").update([...takeIds].sort().join("\n")).digest("hex").slice(0, 20);
  return path.join(storeRoot(), "master-curves", `${key}.json`);
}

/** Whether `t` may stand in a reference set for `source`. */
export function referenceCandidate(t: SoundTake, source: SoundTake): boolean {
  return t.id !== source.id && t.parentId !== source.id && t.kind === "music" && t.verdict === "kept" && t.file !== null && !isArchived(t) && t.origin !== "master" && t.origin !== "fixture";
}

/** The house genre of a take: its own first genre term, else what its track's facts say (a Suno partner's lane). */
async function genreOf(t: SoundTake): Promise<string | undefined> {
  const own = t.terms.genre[0];
  if (own !== undefined && own.trim() !== "") return own;
  const f = await readTrackFacts({ store: "take", id: t.id });
  return f.ok ? f.value.houseGenre : undefined;
}

/** Pure: the reference for `source` given its genre and the store's takes with theirs. */
export function chooseReference(source: SoundTake, genre: string | undefined, takes: readonly { readonly take: SoundTake; readonly genre: string | undefined }[]): HouseReference {
  if (genre === undefined || genre.trim() === "") return MISU("no house genre");
  const peers = takes.filter((x) => x.genre !== undefined && norm(x.genre) === norm(genre) && referenceCandidate(x.take, source)).map((x) => x.take);
  if (peers.length < HOUSE_MIN) return MISU("under three local files");
  const sorted = [...peers].sort((a, b) => a.id.localeCompare(b.id));
  const takeIds = sorted.map((t) => t.id);
  return { reference: { kind: "genre", genre, n: sorted.length }, files: sorted.map((t) => filePathAbs(t.file!.path)), takeIds, cache: curveCachePath(takeIds) };
}

/** The reference tone-1 aims `source` at, read from the sound store now. */
export async function houseReference(source: SoundTake): Promise<HouseReference> {
  const genre = await genreOf(source);
  if (genre === undefined) return MISU("no house genre");
  // A record whose bytes are gone is not on this box: the sidecar would refuse the whole set for it.
  const all = (await readTakes()).takes.filter((t) => referenceCandidate(t, source) && existsSync(filePathAbs(t.file!.path)));
  const takes = await Promise.all(all.map(async (take) => ({ take, genre: await genreOf(take) })));
  return chooseReference(source, genre, takes);
}
