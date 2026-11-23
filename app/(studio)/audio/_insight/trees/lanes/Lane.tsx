"use client";

// ONE SONG, ONE LANE - the head (title, genre, how many tracks and how many are scored), the
// tree read left to right, and the rating column. Folded to its best line by default; the head's
// toggle shows the branches off it; pressing a track opens the whole lane as scoring cards.
// A lane is also a drop target: a track let go anywhere on it lands under the song's root.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { cx } from "@gt/ui/components/cx.ts";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import type { PlacedSong } from "../view.ts";
import { Branch } from "./Branch.tsx";
import { useHands } from "./ctx.ts";
import { offSpine, spineTree, type Level } from "./read.ts";
import { Rating } from "./Rating.tsx";
import { useDropOn } from "./Tile.tsx";
import s from "./lanes.module.css";

export type LaneProps = {
  readonly song: PlacedSong;
  readonly level: Level;
  readonly onTree: (on: boolean) => void;
  readonly onClose: () => void;
};

export function Lane({ song, level, onTree, onClose }: LaneProps) {
  const h = useHands();
  const id = song.song.id;
  const off = offSpine(song);
  const drop = useDropOn(id, song.song.root);
  const tree = level === "spine" ? spineTree(song.tree) : song.tree;
  return (
    <section data-flip={`lane:${id}`} className={cx(s.lane, level === "open" && s.laneOpen, h.armed !== null && s.laneTarget)} aria-label={song.song.title} {...drop}>
      <header className={s.head}>
        <span className={s.songTitle}>{song.song.title}</span>
        <span className={s.headMeta}>
          {song.song.genre !== null && <Chip label={song.song.genre} casing="lower" />}
          <Tally value={song.scored} of={song.count} label="scored" />
        </span>
        <span className={s.headActs}>
          {level === "open" ? (
            <Button label="fold" size="sm" glyph="up" onPress={onClose} />
          ) : (
            off > 0 && <Chip label="branches" value={off} casing="lower" pressed={level === "tree"} name={`${off} ${off === 1 ? "track" : "tracks"} off the best line`} onPress={() => onTree(level !== "tree")} />
          )}
        </span>
      </header>
      <div className={cx(s.treeArea, level === "open" && s.treeOpen)}>
        <Branch song={id} node={tree} level={level} />
      </div>
      <Rating song={song} />
    </section>
  );
}
