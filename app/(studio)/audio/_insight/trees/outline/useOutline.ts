"use client";

// THE OUTLINE'S OWN STATE - what is unfolded, sorted, filtered, focused and selected, apart from the trees'
// state (../useTrees.ts). A tree act lands here: the song it went into unfolds and its row glows; when the
// store names the song anew (a derived song stored on its first match, a new tree given its st- id) that
// song unfolds too, once the re-read draws it.
import { useMemo, useState } from "react";

import { newSongId, type How } from "../edits.ts";
import type { TreesState } from "../useTrees.ts";
import type { TrackKey } from "../view.ts";
import { filterSongs, orderSongs, rowsOf, songRowId, trackRowId, type SortBy } from "./rows.ts";

const LANDED_MS = 1800;

export function useOutline(trees: TreesState) {
  const { placed } = trees;
  const [now] = useState(() => Date.now());
  const [sort, setSort] = useState<SortBy>("rating");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [focused, setFocused] = useState<string | null>(null);
  const [dim, setDim] = useState(0);
  const [card, setCard] = useState<TrackKey | null>(null);
  const [selected, setSelected] = useState<TrackKey | null>(placed.loose.find((l) => l.suggestions.length > 0)?.key ?? null);
  const [landed, setLanded] = useState<string | null>(null);

  const songs = useMemo(() => filterSongs(orderSongs(placed.songs, sort), q), [placed.songs, sort, q]);
  const rows = useMemo(() => rowsOf(songs, open), [songs, open]);
  const scored = placed.songs.reduce((n, x) => n + x.scored, 0) + placed.loose.filter((l) => l.track.rubric.scored === l.track.rubric.of).length;
  const allOpen = placed.songs.length > 0 && placed.songs.every((x) => open.has(x.song.id));

  const fold = (song: string, on: boolean): void =>
    setOpen((o) => {
      const n = new Set(o);
      if (on) n.add(song);
      else n.delete(song);
      return n;
    });
  const foldAll = (on: boolean): void => setOpen(on ? new Set(placed.songs.map((x) => x.song.id)) : new Set());
  const glow = (id: string): void => {
    setLanded(id);
    setTimeout(() => setLanded((l) => (l === id ? null : l)), LANDED_MS);
  };
  // The store may answer with another id than the one drawn: unfold that one as well.
  const named = (drawn: string, answer: Promise<string | null>): void => {
    void answer.then((id) => {
      if (id !== null && id !== drawn) fold(id, true);
    });
  };
  /** Focus a row: the state, and DOM focus once it is drawn. */
  const focus = (id: string): void => {
    setFocused(id);
    setDim(0);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)?.focus());
  };
  // The next loose track to work on, once this one has left the pile.
  // A peer suggestion takes the peer out of the pile with it (it roots the new song).
  const nextLoose = (key: TrackKey, also: TrackKey | null = null): TrackKey | null => {
    const rest = placed.loose.filter((l) => l.key !== key && l.key !== also);
    const i = placed.loose.findIndex((l) => l.key === key);
    return (rest[Math.min(Math.max(0, i), rest.length - 1)] ?? null)?.key ?? null;
  };

  const match = (key: TrackKey, song: string, parent: TrackKey, how: How): void => {
    setSelected(nextLoose(key, song.startsWith("derived:") ? parent : null));
    fold(song, true);
    glow(trackRowId(key));
    const answer = trees.match(key, song, parent, how);
    named(song, answer);
    void answer.then((id) => {
      if (id === null) setSelected(key);
    });
  };
  const newTree = (key: TrackKey): void => {
    setSelected(nextLoose(key));
    const song = newSongId(key);
    fold(song, true);
    glow(songRowId(song));
    const answer = trees.newTree(key);
    named(song, answer);
    void answer.then((id) => {
      if (id === null) setSelected(key);
    });
  };
  const loose = (key: TrackKey): void => {
    if (focused === trackRowId(key)) setFocused(null);
    void trees.unmatch(key).then((done) => {
      if (done) setSelected(key);
    });
  };

  return { now, sort, setSort, q, setQ, rows, scored, allOpen, fold, foldAll, focused, setFocused, focus, dim, setDim, card, setCard, selected, setSelected, landed, match, newTree, loose };
}
