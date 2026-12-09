// THE SONG-TREE SIDECAR (spark rubric-song-trees WP1): `<sound store>/song-trees.json`, the trees a person made and
// the members a person placed (@gt/domain/songTree SongTreeFile). Written only inside the sound store's withStore by
// lib/sound/songTrees.ts, with the store's tmp+rename (writeJsonAtomic) - one lock, not two, as suno.json and
// suno-facts.json are. A missing file is an empty one; a file that does not parse or does not hold is a Result error
// naming the file and is never overwritten (an act refuses before it writes).
import { readFile } from "node:fs/promises";
import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import { EMPTY_SONG_TREES, parseSongTreeFile, type SongTreeFile, type SongTreeMember, type SongTreeRecord, type TrackKey } from "@gt/domain/songTree";

import { storeRoot, writeJsonAtomic } from "../store.ts";

export const SONG_TREES_FILE = "song-trees.json";
export const songTreesPath = (): string => path.join(storeRoot(), SONG_TREES_FILE);

/** The file as written, or why it cannot be read. */
export async function readSidecar(): Promise<Result<SongTreeFile>> {
  const file = songTreesPath();
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return ok(EMPTY_SONG_TREES);
    return err("internal", `${file} could not be read: ${(e as Error).message}`, { cause: e });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return err("internal", `${file} is not valid JSON (${(e as Error).message}); refusing to overwrite it`);
  }
  const held = parseSongTreeFile(parsed);
  return held.ok ? held : err("internal", `${file} does not hold (${held.error.message}); refusing to overwrite it`);
}

/** A copy an act may change in place, then write. */
export type Draft = { version: 1; trees: SongTreeRecord[]; members: Record<TrackKey, SongTreeMember>; loose: TrackKey[] };

export const draftOf = (f: SongTreeFile): Draft => ({ version: 1, trees: [...f.trees], members: { ...f.members }, loose: [...(f.loose ?? [])] });

/** Write the draft (inside the caller's withStore): `loose` omitted when empty. */
export async function writeSidecar(d: Draft): Promise<void> {
  const out: SongTreeFile = { version: 1, trees: d.trees, members: d.members, ...(d.loose.length > 0 ? { loose: d.loose } : {}) };
  await writeJsonAtomic(songTreesPath(), out);
}
