"use client";

// THE MUSIC RUBRIC AS SONG TREES (spark rubric-song-trees; the round-1 Outline, 2026-11-23): the song trees
// as a dense tree-table with the match desk beside it. One row per song, folded by default, so thirty songs
// read as one screen of summaries - title, size, scored, the pick, a mini-bar per track and the overall
// rating in a fixed right column; a song unfolds into its tree, each track indented under its parent with
// the HOW on the row and its three dimensions scoreable in place. The right pane is the loose pile:
// suggestions accepted in one press, a search-and-place for anywhere else, a new tree.
//
// Served by ../read.ts `readSongTreeView` (the store's, or the fixture side's seeded library); every act is
// optimistic over the store (./useTrees.ts). A failed read is a line over an empty outline, never a blank
// page. One transport for the whole surface; the keys are the keymap's (./outline/useOutlineKeys.ts).
import { useRouter } from "next/navigation";
import { useState } from "react";

import { GENRES } from "@gt/domain/release";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { withMaster, withSuno } from "@gt/ui/components/track-menu/menu.ts";
import { useTrackManage } from "@gt/ui/components/track-menu/useTrackManage.tsx";
import { useTrackMenu } from "@gt/ui/components/track-menu/useTrackMenu.tsx";

import { useShell } from "../../../_shell/Providers.tsx";
import { manageActs, type TrackDeskActs } from "../../_audio/trackClient.ts";
import { useTransport } from "../../_audio/useTransport.ts";
import { masterHref, remakeHref } from "../../studio/url.ts";
import type { SongTreesRead } from "../read.ts";
import { RUBRIC_MODE } from "../Rubric.tsx";
import { MatchDesk } from "./outline/MatchDesk.tsx";
import { OutlineBar } from "./outline/OutlineBar.tsx";
import { OutlineTable } from "./outline/OutlineTable.tsx";
import { useOutline } from "./outline/useOutline.ts";
import { useDrop } from "./outline/useDrop.ts";
import { useOutlineKeys } from "./outline/useOutlineKeys.ts";
import s from "./outline/outline.module.css";
import { useTrees, type TreesActs } from "./useTrees.ts";
import type { PlacedNode, SongTreeView, TrackKey } from "./view.ts";

export type SongTreesProps = { readonly read: SongTreesRead; readonly acts: { readonly trees: TreesActs; readonly track: TrackDeskActs } };

const EMPTY: SongTreeView = { tracks: {}, songs: [], loose: [] };

export function SongTrees({ read, acts }: SongTreesProps) {
  const router = useRouter();
  const { toast } = useShell();
  const [heard, setHeard] = useState<string | null>(null);
  const transport = useTransport((w) => setHeard(w));
  const trees = useTrees(read.trees.ok ? read.trees.value : EMPTY, { acts: acts.trees, side: read.side, onChanged: () => router.refresh(), onRefused: (line) => toast(line) });
  const o = useOutline(trees);
  const trackMenu = useTrackMenu();
  const manage = useTrackManage({ acts: manageActs(acts.track), releaseGenres: GENRES, onChanged: () => router.refresh(), onRefusal: setHeard, onRemake: (ref) => router.push(remakeHref(ref)) });
  const play = (key: string, src: string): void => {
    setHeard(null);
    transport.toggle(key, src);
  };
  const facts = useOutlineKeys({ rows: o.rows, focused: o.focused, dim: o.dim, card: o.card, focus: o.focus, setDim: o.setDim, fold: o.fold, setCard: o.setCard, score: trees.score, play });
  const menuOf = (n: PlacedNode) => {
    const t = n.track;
    // Master takes a take; a Suno clip with no pulled take has none to master.
    const master = t.ref.store === "take" && t.verdict === "kept" && t.src !== null ? () => router.push(masterHref({ take: t.ref.id })) : undefined;
    return trackMenu.bind(t.title, () => withSuno(withMaster(manage.items({ ref: t.ref, title: t.title }), master), t.sunoUrl));
  };

  const [held, setHeld] = useState<TrackKey | null>(null);
  const drop = useDrop((key, target, how) => {
    setHeld(null);
    if (target.kind === "new") o.newTree(key);
    else if (target.kind === "loose") o.loose(key);
    else o.match(key, target.song, target.parent, how);
  });
  const hold = (key: TrackKey | null): void => {
    setHeld(key);
    if (key === null) drop.clear();
  };

  const { placed } = trees;
  // A held track that sits in a song (not the loose pile) can be dropped back on the desk.
  const placedHeld = held !== null && !placed.loose.some((l) => l.key === held);
  const failed = read.trees.ok ? null : read.trees.error;
  const refusal = trees.refusal ?? heard;
  return (
    <div className={s.page}>
      <div className={s.outline}>
        <section className={s.main} aria-label="song trees">
          <OutlineBar sort={o.sort} onSort={o.setSort} q={o.q} onQ={o.setQ} allOpen={o.allOpen} onAll={o.foldAll} songs={placed.songs.length} tracks={placed.total} scored={o.scored} />
          {failed !== null && <ErrorLine message={`song trees: ${failed}`} />}
          {refusal !== null && <ErrorLine message={refusal} live />}
          <div className={s.head} aria-hidden="true">
            <span>song</span>
            <span>tracks</span>
            <span>means · dimensions</span>
            <span>scored</span>
            <span className={s.headRate}>rating</span>
          </div>
          {failed === null && placed.total === 0 ? (
            <Empty label="no music tracks yet" />
          ) : (
            <OutlineTable
              rows={o.rows}
              placed={placed}
              focused={o.focused}
              dim={o.dim}
              card={o.card}
              landed={o.landed}
              playing={transport.playing}
              loading={transport.loading}
              busy={trees.busy}
              now={o.now}
              onFocus={o.setFocused}
              onFold={o.fold}
              onCard={o.setCard}
              onPlay={play}
              onScore={trees.score}
              onLoose={o.loose}
              menuOf={menuOf}
              held={held}
              drop={drop}
              onHold={hold}
            />
          )}
        </section>
        <MatchDesk loose={placed.loose} songs={placed.songs} selected={o.selected} playing={transport.playing} loading={transport.loading} now={o.now} onSelect={o.setSelected} onPlay={play} onScore={trees.score} onMatch={o.match} onNewTree={o.newTree} onHold={hold} {...(placedHeld ? { drop: drop.bind("loose", { kind: "loose" }), dropOn: drop.over?.id === "loose" } : {})} />
        {trackMenu.menu}
        {manage.layer}
      </div>
      <footer className={s.keys}>
        <Keycaps mode={RUBRIC_MODE} label="rubric keys" facts={new Set(facts)} />
      </footer>
    </div>
  );
}
