"use client";

// THE OUTLINE'S KEYS, through the app's one keymap (mode `audio.rubric`, @gt/ui keymap/bindings.ts) - the
// rows the sfx pile already answers keep their meaning here, so one hand scores both: N / P walk the rows
// (a song, then its tracks when it is unfolded), ↑ ↓ the three dimensions, a digit scores the active one
// (0 = 10) and walks on to the next, U clears it, Space plays. The tree adds three: → unfolds a song,
// ← folds it (from one of its tracks too, landing on the song), ⏎ opens a track's card. The facts say
// what the focused row is: `song` on a song and its tracks, `take` on a track.
import { useKeys, type KeyHit } from "@gt/ui/keymap/dispatch";
import { scoreOfKey } from "@gt/ui/components/audio/rubric.ts";

import { RUBRIC_MODE } from "../../Rubric.tsx";
import type { TrackKey, TreeTrack } from "../view.ts";
import { songRowId, type Row } from "./rows.ts";

export type OutlineKeys = {
  readonly rows: readonly Row[];
  readonly focused: string | null;
  readonly dim: number;
  readonly card: TrackKey | null;
  readonly focus: (id: string) => void;
  readonly setDim: (dim: number) => void;
  readonly fold: (song: string, open: boolean) => void;
  readonly setCard: (key: TrackKey | null) => void;
  readonly score: (key: TrackKey, dim: string, value: number | null) => void;
  readonly play: (key: TrackKey, src: string) => void;
};

/** What the focused row is, as the keymap's `when` reads it. */
export function factsOf(row: Row | undefined): readonly string[] {
  if (row === undefined) return [];
  return row.kind === "song" ? ["song"] : ["song", "take"];
}

export function useOutlineKeys(k: OutlineKeys): readonly string[] {
  const at = k.focused === null ? -1 : k.rows.findIndex((r) => r.id === k.focused);
  const row = at < 0 ? undefined : k.rows[at];
  const track: TreeTrack | undefined = row?.kind === "track" ? row.node.track : undefined;
  const dims = track?.rubric.dims ?? [];
  const walk = (by: number): false | undefined => {
    const next = k.rows[at < 0 ? 0 : at + by];
    if (next === undefined) return false;
    k.focus(next.id);
    return undefined;
  };
  const facts = factsOf(row);

  useKeys(
    RUBRIC_MODE,
    {
      next: () => walk(1),
      prev: () => (at < 0 ? false : walk(-1)),
      dim: (hit: KeyHit) => {
        if (track === undefined) return false;
        k.setDim(Math.max(0, Math.min(dims.length - 1, k.dim + (hit.cap === "↑" ? -1 : 1))));
        return undefined;
      },
      score: (hit: KeyHit) => {
        const v = scoreOfKey(hit.cap);
        const d = dims[k.dim];
        if (track === undefined || d === undefined || v === null) return false;
        k.score(track.key, d.dim, v);
        k.setDim(Math.min(k.dim + 1, dims.length - 1));
        return undefined;
      },
      clear: () => {
        const d = dims[k.dim];
        if (track === undefined || d === undefined || d.value === null) return false;
        k.score(track.key, d.dim, null);
        return undefined;
      },
      play: () => {
        if (track === undefined || track.src === null) return false;
        k.play(track.key, track.src);
        return undefined;
      },
      unfold: () => {
        if (row?.kind !== "song") return false;
        if (row.open) return walk(1);
        k.fold(row.song.song.id, true);
        return undefined;
      },
      fold: () => {
        if (row === undefined) return false;
        const song = row.song.song.id;
        if (row.kind === "song" && !row.open) return false;
        k.fold(song, false);
        if (row.kind === "track") k.focus(songRowId(song));
        return undefined;
      },
      card: () => {
        if (track === undefined) return false;
        k.setCard(k.card === track.key ? null : track.key);
        return undefined;
      },
    },
    { facts },
  );
  return facts;
}
