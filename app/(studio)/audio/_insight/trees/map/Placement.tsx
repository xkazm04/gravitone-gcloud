"use client";

// WHERE A TRACK GOES - a loose track's suggestions (one press accepts), a new tree, and the
// manual put: a song, a parent in it, a how. A placed track (not a song's first) may move the
// same way or go back to the unsorted pile.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Select } from "@gt/ui/components/field/Field.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";

import { flatten } from "../place.ts";
import { HOWS, type Placed, type Suggestion, type TrackHow, type TrackKey } from "../view.ts";
import s from "./map.module.css";

type How = Exclude<TrackHow, "root">;

type Props = {
  readonly placed: Placed;
  readonly trackKey: TrackKey;
  /** null: loose. */
  readonly song: string | null;
  readonly suggestions: readonly Suggestion[];
  readonly titleOf: (key: TrackKey) => string;
  readonly onMatch: (song: string, parent: TrackKey, how: How) => void;
  readonly onNewTree: () => void;
  readonly onUnmatch: () => void;
};

function Manual({ placed, trackKey, start, onMatch }: { readonly placed: Placed; readonly trackKey: TrackKey; readonly start: string; readonly onMatch: Props["onMatch"] }) {
  const [song, setSong] = useState(start);
  const [how, setHow] = useState<How>("version");
  const target = placed.songs.find((p) => p.song.id === song);
  const parents = target === undefined ? [] : flatten(target.tree).filter((n) => n.track.key !== trackKey);
  const [parent, setParent] = useState<string>("");
  const chosen = parents.some((n) => n.track.key === parent) ? parent : (parents[0]?.track.key ?? "");
  return (
    <div className={s.place}>
      <Select label="song" value={song} onChange={setSong} options={placed.songs.map((p) => ({ value: p.song.id, label: p.song.title }))} />
      <Select label="under" value={chosen} onChange={setParent} options={parents.map((n) => ({ value: n.track.key, label: `${"· ".repeat(n.depth)}${n.track.title} · ${n.track.provider}` }))} />
      <Select label="how" value={how} onChange={setHow} options={HOWS.map((h) => ({ value: h, label: h }))} />
      <div className={s.row}>
        <Button label="match" size="sm" tone="cyan" disabled={chosen === ""} onPress={() => onMatch(song, chosen, how)} />
      </div>
    </div>
  );
}

export function Placement({ placed, trackKey, song, suggestions, titleOf, onMatch, onNewTree, onUnmatch }: Props) {
  const root = song !== null && placed.songs.some((p) => p.song.id === song && p.tree.track.key === trackKey);
  if (root) return null;
  const songTitle = (id: string): string => placed.songs.find((p) => p.song.id === id)?.song.title ?? id;
  const start = song ?? suggestions[0]?.song ?? placed.songs[0]?.song.id ?? "";
  return (
    <section className={s.place} aria-label="placement">
      {song === null && suggestions.length > 0 && (
        <>
          <CapsHeading text="suggested" tally={{ value: suggestions.length }} level={4} />
          {suggestions.map((g) => (
            <div key={`${g.song}>${g.parent}`} className={s.sugg}>
              <span className={s.suggText}>
                <span>
                  {g.how} of {titleOf(g.parent)}
                </span>
                <small>
                  {songTitle(g.song)} · {g.why}
                </small>
              </span>
              <Button label="accept" size="sm" tone="emerald" onPress={() => onMatch(g.song, g.parent, g.how)} />
            </div>
          ))}
        </>
      )}
      <CapsHeading text={song === null ? "match" : "move"} level={4} />
      <Manual key={`${trackKey}:${start}`} placed={placed} trackKey={trackKey} start={start} onMatch={onMatch} />
      <div className={s.row}>
        {song === null ? <Button label="new tree" size="sm" onPress={onNewTree} /> : <Button label="send to unsorted" size="sm" tone="rose" onPress={onUnmatch} />}
      </div>
    </section>
  );
}
