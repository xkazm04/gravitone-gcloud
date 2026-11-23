"use client";

// THE MAP'S LINES: a tree edge per parent -> child in the how's hue (dashed when the person
// placed it), the how's word on the edge's last bend, and a dashed arc from each loose track to
// every parent it was suggested under (amber for the selected track). Paths are CSS `path()`
// values so a re-place glides them with the nodes.
import type { TrackKey } from "../view.ts";
import { arc, elbow, type MapLayout } from "./layout.ts";
import s from "./map.module.css";

const HOW_GAP = 75;

/**
 * `far`: the suggestion arcs alone (the trees are discs at that band), all of them: where the pile
 * wants to go. Closer in, only the selected track's arcs and those into the open song.
 */
export function Edges({ layout, selected, song, far }: { readonly layout: MapLayout; readonly selected: TrackKey | null; readonly song: string | null; readonly far: boolean }) {
  const { world } = layout;
  const links = far ? layout.links : layout.links.filter((l) => l.key === selected || (song !== null && layout.nodes.get(l.parent)?.song === song));
  return (
    <>
      <svg className={s.edges} width={world.x + world.w} height={world.y + world.h} aria-hidden="true">
        {!far &&
          layout.edges.map((e) => (
          <path key={e.child} className={`${s.edge} ${s[`h-${e.how}`]}`} data-by={e.by ?? undefined} style={{ d: `path("${elbow(e.a, e.b)}")` }} />
        ))}
        {links.map((l) => (
          <path key={`${l.key}>${l.parent}`} className={s.link} data-on={l.key === selected ? "1" : undefined} style={{ d: `path("${arc(l.a, l.b)}")` }} />
        ))}
      </svg>
      {!far &&
        layout.edges.map((e) => (
        <span key={e.child} className={`${s.how} ${s[`h-${e.how}`]}`} style={{ transform: `translate(${e.b.x - HOW_GAP}px, ${e.b.y}px) translate(-50%, -50%)` }} aria-hidden="true">
          {e.how}
        </span>
      ))}
    </>
  );
}
