"use client";

// THE LOOSE PILE, DOCKED - every track no link has placed, as a row of cards along the foot of
// the desk. A card carries its suggestions (one press matches), "new tree", and "place": armed,
// every tile and card above turns into a target and the chosen HOW is the edge it lands on. The
// same card dragged onto a tile (or a lane) does the same. A suggestion names its own HOW.
import { PlayMark } from "@gt/ui/components/audio/AudioPreview.tsx";
import { meanWord } from "@gt/ui/components/audio/rubric.ts";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { cx } from "@gt/ui/components/cx.ts";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";

import { HOWS, type PlacedLoose } from "../view.ts";
import { useHands, type How } from "./ctx.ts";
import { clock } from "./read.ts";
import { dragFrom } from "./Tile.tsx";
import s from "./tray.module.css";

export type TrayProps = {
  readonly loose: readonly PlacedLoose[];
  readonly songTitle: (id: string) => string | undefined;
  readonly armedTitle: string | null;
  readonly onHow: (h: How) => void;
  readonly onMatch: (key: string, song: string, parent: string, how: How) => void;
  readonly onNew: (key: string) => void;
};

function LooseCard({ l, songTitle, onMatch, onNew }: { readonly l: PlacedLoose } & Pick<TrayProps, "songTitle" | "onMatch" | "onNew">) {
  const h = useHands();
  const t = l.track;
  const len = clock(t.durationS);
  const armed = h.armed === t.key;
  return (
    <article data-flip={t.key} className={cx(s.card, armed && s.armed)} draggable onDragStart={dragFrom(t.key)} aria-label={t.title}>
      <div className={s.head}>
        {t.src !== null && (
          <button type="button" className={cx(s.play, h.playing === t.key && s.playOn)} aria-label={`${h.playing === t.key ? "pause" : "play"} ${t.title}`} onClick={() => h.play(t)}>
            <PlayMark on={h.playing === t.key} className={s.playMark} />
          </button>
        )}
        <span className={s.title}>{t.title}</span>
        <b className={cx(s.mean, t.rubric.mean === null && s.unscored)} aria-label={`mean ${meanWord(t.rubric.mean)}`}>
          {meanWord(t.rubric.mean)}
        </b>
      </div>
      <div className={s.facts}>
        <Chip label={t.provider} casing="lower" />
        {t.verdict === "rejected" && <Chip label="rejected" casing="lower" tone="rose" />}
        {len !== null && <span className={s.fact}>{len}</span>}
      </div>
      <div className={s.sugs}>
        {l.suggestions.flatMap((g) => {
          const title = songTitle(g.song);
          return title === undefined
            ? []
            : [<Chip key={`${g.song}:${g.parent}`} label={g.how} value={title} tone="cyan" casing="lower" name={`${g.how} of ${title}, ${g.why}`} onPress={() => onMatch(t.key, g.song, g.parent, g.how)} />];
        })}
      </div>
      <div className={s.acts}>
        <Button label={armed ? "placing" : "place"} size="sm" tone="cyan" solid={armed} onPress={() => h.arm(armed ? null : t.key)} />
        <Button label="new tree" size="sm" onPress={() => onNew(t.key)} />
      </div>
    </article>
  );
}

export function Tray({ loose, songTitle, armedTitle, onHow, onMatch, onNew }: TrayProps) {
  const h = useHands();
  const suggested = loose.filter((l) => l.suggestions.length > 0).length;
  return (
    <aside className={s.tray} aria-label="loose tracks">
      <div className={s.bar}>
        <CapsHeading text="loose" tally={{ value: suggested, of: loose.length, label: "suggested" }} level={2} />
        <Seg label="how" options={HOWS.map((x) => ({ value: x, label: x }))} value={h.how} onChange={onHow} />
        {armedTitle !== null && (
          <span className={s.armedLine}>
            <Chip label="placing" value={armedTitle} tone="cyan" casing="lower" dot />
            <Button label="cancel" size="sm" onPress={() => h.arm(null)} />
          </span>
        )}
      </div>
      <div className={s.row}>
        {loose.map((l) => (
          <LooseCard key={l.key} l={l} songTitle={songTitle} onMatch={onMatch} onNew={onNew} />
        ))}
      </div>
    </aside>
  );
}
