"use client";

// PUT A LOOSE TRACK ANYWHERE - search the placed songs and their tracks, pick the parent, pick
// the HOW, place. The hits are a listbox of the parent candidates (the song's root first, then
// its tracks in drawn order, indented by depth); Place is pressed once the parent is chosen.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { cx } from "@gt/ui/components/cx.ts";
import { Field, Select } from "@gt/ui/components/field/Field.tsx";

import { HOWS, type PlacedSong, type TrackHow, type TrackKey } from "../view.ts";
import { targetsOf, type Target } from "./rows.ts";
import s from "./outline.module.css";

type How = Exclude<TrackHow, "root">;
const HOW_OPTIONS = HOWS.map((h) => ({ value: h, label: h }));

export type PlacerProps = {
  readonly songs: readonly PlacedSong[];
  readonly title: string;
  readonly onPlace: (song: string, parent: TrackKey, how: How) => void;
};

export function Placer({ songs, title, onPlace }: PlacerProps) {
  const [q, setQ] = useState("");
  const [how, setHow] = useState<How>("version");
  const [chosen, setChosen] = useState<Target | null>(null);
  const hits = q.trim() === "" ? [] : targetsOf(songs, q, 8);
  return (
    <div className={s.placer}>
      <Field label={`song or track for ${title}`} type="search" value={q} placeholder="song or track" autoComplete="off" onChange={(v) => { setQ(v); setChosen(null); }} />
      {hits.length > 0 && (
        <ul className={s.hits} role="listbox" aria-label="parent">
          {hits.map((h) => {
            const on = chosen?.parent === h.parent;
            return (
              <li key={h.parent} role="option" aria-selected={on}>
                <button type="button" className={cx(s.hit, on && s.hitOn)} style={{ paddingInlineStart: `calc(var(--sp-3) + var(--sp-5) * ${h.depth})` }} onClick={() => setChosen(h)}>
                  <span className={s.hitSong}>{h.depth === 0 ? h.songTitle : h.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className={s.placeRow}>
        <Select label={`how ${title} came from its parent`} options={HOW_OPTIONS} value={how} onChange={setHow} />
        <Button label={chosen === null ? "place" : `place under ${chosen.songTitle}`} size="sm" tone="cyan" disabled={chosen === null} onPress={() => { if (chosen !== null) onPlace(chosen.song, chosen.parent, how); }} />
      </div>
    </div>
  );
}
