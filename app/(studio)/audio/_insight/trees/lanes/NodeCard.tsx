"use client";

// ONE TRACK, OPEN - the lane's scoring level: @gt/ui's RubricCard as it is on the desk today
// (three dimensions, ten steps each), under it the track's facts the card does not carry (how it
// came, who placed it, length, age) and the two moves a placed track has: place it elsewhere, or
// send it back to the loose pile. A root has no parent to leave, so it has neither.
import { RubricCard } from "@gt/ui/components/audio/Rubric.tsx";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { cx } from "@gt/ui/components/cx.ts";

import type { PlacedNode } from "../view.ts";
import { useHands } from "./ctx.ts";
import { ageOf, clock } from "./read.ts";
import { useDropOn } from "./Tile.tsx";
import s from "./lanes.module.css";

export function NodeCard({ song, node }: { readonly song: string; readonly node: PlacedNode }) {
  const h = useHands();
  const t = node.track;
  const target = h.armed !== null && h.armed !== t.key;
  const drop = useDropOn(song, t.key);
  const len = clock(t.durationS);
  return (
    <div data-flip={t.key} className={cx(s.card, node.pick && s.pickCard, target && s.target)} {...drop}>
      <RubricCard
        take={t}
        focused={h.focused === t.key}
        dim={h.dim}
        playing={h.playing === t.key}
        busy={[]}
        onFocus={() => {
          if (h.focused !== t.key) h.focus(song, t.key);
        }}
        onPlay={() => h.play(t)}
        onScore={(d, v) => h.score(t.key, d, v)}
      />
      <div className={s.cardFoot}>
        {node.pick && <Chip label="pick" tone="emerald" casing="lower" dot />}
        {/* HOW is on the edge already; the card says only when the person, not a link, placed it. */}
        {node.by === "manual" && <Chip label="manual" casing="lower" tone="cyan" ghost name={`${node.how}, placed by hand`} />}
        {len !== null && <span className={s.fact}>{len}</span>}
        <span className={s.fact}>{ageOf(t.createdAt, h.now)}</span>
        <span className={s.grow} />
        {target ? (
          <Button label="under this" size="sm" tone="cyan" solid onPress={() => h.drop(song, t.key)} />
        ) : (
          node.how !== "root" && (
            <>
              <Button label="move" size="sm" onPress={() => h.arm(t.key)} />
              <Button label="loose" size="sm" glyph="down" onPress={() => h.unmatch(t.key)} />
            </>
          )
        )}
      </div>
    </div>
  );
}
