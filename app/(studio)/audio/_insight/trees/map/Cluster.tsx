"use client";

// ONE SONG ON THE MAP: its frame at every band; at far a disc whose ring is the rating out of
// ten (emerald once proven, 7+), with the title and the counts; at mid and near a head line over
// the tree. The disc is a button that flies the camera into the song.
import { meanWord } from "@gt/ui/components/audio/rubric.ts";

import type { Band } from "./camera.ts";
import type { MapCluster } from "./layout.ts";
import s from "./map.module.css";

const PROVEN = 7;

function Disc({ c, onOpen }: { readonly c: MapCluster; readonly onOpen: () => void }) {
  const p = c.placed;
  const d = Math.min(c.w, c.h) * 0.82;
  const R = 48;
  const len = 2 * Math.PI * R;
  const frac = p.rating === null ? 0 : p.rating / 10;
  return (
    <button type="button" tabIndex={-1} className={s.disc} style={{ width: d, height: d, fontSize: `max(calc(var(--fs-micro) * var(--inv)), ${d * 0.075}px)` }} onClick={onOpen} aria-label={`${p.song.title}, rating ${meanWord(p.rating)}`}>
      <svg className={s.ring} viewBox="0 0 100 100" aria-hidden="true">
        <circle className={s.ringBase} cx="50" cy="50" r={R} strokeWidth="1.2" />
        {p.rating !== null && <circle className={s.ringVal} data-proven={p.rating >= PROVEN ? "1" : undefined} cx="50" cy="50" r={R} strokeWidth="3" strokeDasharray={`${len * frac} ${len}`} />}
      </svg>
      <span className={s.discBody}>
        <b className={s.discRate} data-none={p.rating === null ? "1" : undefined} style={{ fontSize: d * 0.24 }}>
          {meanWord(p.rating)}
        </b>
        <span className={s.discTitle}>{p.song.title}</span>
        <span className={s.discMeta}>
          {p.scored}/{p.count}
        </span>
      </span>
    </button>
  );
}

export function Cluster({ c, band, on, onOpen }: { readonly c: MapCluster; readonly band: Band; readonly on: boolean; readonly onOpen: () => void }) {
  const p = c.placed;
  return (
    <div className={s.cluster} data-on={on ? "1" : undefined} style={{ width: c.w, height: c.h, transform: `translate(${c.x}px, ${c.y}px)` }}>
      {band === "far" ? (
        <Disc c={c} onOpen={onOpen} />
      ) : (
        <div className={s.clusterHead}>
          <b>{meanWord(p.rating)}</b>
          <span>{p.song.title}</span>
          <small>
            {p.scored}/{p.count}{p.song.genre === null ? "" : ` · ${p.song.genre}`}
          </small>
        </div>
      )}
    </div>
  );
}
