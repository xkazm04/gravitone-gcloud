"use client";

// DIRECTION C, OUTLINE (spark rubric-song-trees prototype round, 2026-11-23): the song trees as a
// dense tree-table with the match desk beside it. One row per song, folded by default, so thirty
// songs read as one screen of summaries - title, size, scored, the pick, a mini-bar per track and
// the overall rating in a fixed right column; a song unfolds into its tree, each track indented
// under its parent with the HOW on the row and its three dimensions scoreable in place. The right
// pane is the loose pile: suggestions accepted in one press, a search-and-place for anywhere else,
// a new tree. Keyboard first (./outline/keys.ts); one transport for the whole surface.
import { useMemo, useState } from "react";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { useTransport } from "../../_audio/useTransport.ts";
import { MatchDesk } from "./outline/MatchDesk.tsx";
import { OutlineBar } from "./outline/OutlineBar.tsx";
import { OutlineTable } from "./outline/OutlineTable.tsx";
import { filterSongs, orderSongs, rowsOf, songRowId, trackRowId, type SortBy } from "./outline/rows.ts";
import s from "./outline/outline.module.css";
import type { TreesState } from "./useTrees.ts";
import type { TrackKey, TreeTrack } from "./view.ts";

export type TreesProps = { readonly trees: TreesState; readonly trackOf: (key: TrackKey) => TreeTrack | undefined };

const LANDED_MS = 1800;

export function TreesOutline({ trees }: TreesProps) {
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
  const [refusal, setRefusal] = useState<string | null>(null);
  const transport = useTransport((w) => setRefusal(w));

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
  const land = (song: string, key: TrackKey): void => {
    fold(song, true);
    const id = trackRowId(key);
    setLanded(id);
    setTimeout(() => setLanded((l) => (l === id ? null : l)), LANDED_MS);
  };
  // The next loose track to work on, once this one has left the pile.
  const nextLoose = (key: TrackKey): TrackKey | null => {
    const rest = placed.loose.filter((l) => l.key !== key);
    const i = placed.loose.findIndex((l) => l.key === key);
    return (rest[Math.min(Math.max(0, i), rest.length - 1)] ?? null)?.key ?? null;
  };
  const play = (key: TrackKey, src: string): void => {
    setRefusal(null);
    transport.toggle(key, src);
  };

  return (
    <div className={s.outline}>
      <section className={s.main} aria-label="song trees">
        <OutlineBar sort={sort} onSort={setSort} q={q} onQ={setQ} allOpen={allOpen} onAll={(on) => setOpen(on ? new Set(placed.songs.map((x) => x.song.id)) : new Set())} songs={placed.songs.length} tracks={placed.total} scored={scored} />
        {refusal !== null && <ErrorLine message={refusal} live />}
        <div className={s.head} aria-hidden="true">
          <span>song</span>
          <span>tracks</span>
          <span>means · dimensions</span>
          <span>scored</span>
          <span className={s.headRate}>rating</span>
        </div>
        <OutlineTable
          rows={rows}
          placed={placed}
          focused={focused}
          dim={dim}
          card={card}
          landed={landed}
          playing={transport.playing}
          now={now}
          onFocus={setFocused}
          onDim={setDim}
          onFold={fold}
          onCard={setCard}
          onPlay={play}
          onScore={trees.score}
          onLoose={(key) => {
            trees.unmatch(key);
            setSelected(key);
            if (focused === trackRowId(key)) setFocused(null);
          }}
        />
      </section>
      <MatchDesk
        loose={placed.loose}
        songs={placed.songs}
        selected={selected}
        playing={transport.playing}
        now={now}
        onSelect={setSelected}
        onPlay={play}
        onScore={trees.score}
        onMatch={(key, song, parent, how) => {
          setSelected(nextLoose(key));
          trees.match(key, song, parent, how);
          land(song, key);
        }}
        onNewTree={(key) => {
          setSelected(nextLoose(key));
          trees.newTree(key);
          const song = `song-new-${key}`;
          fold(song, true);
          setLanded(songRowId(song));
          setTimeout(() => setLanded((l) => (l === songRowId(song) ? null : l)), LANDED_MS);
        }}
      />
    </div>
  );
}
