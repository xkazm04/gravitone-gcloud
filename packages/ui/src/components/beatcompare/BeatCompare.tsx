// A STAGED REVISION, BEAT BY BEAT (tiger C3a; the rows are lib/script/compare.ts's). One shape for
// what a revision does to a chain: each beat kept, rewritten, retimed, cut or added, a glyph per
// kind (shape and hue, never hue alone), the timecode before -> after, the old line struck and the
// new one in the work's ink, and the cards each side cites. A simulated revision writes no beat,
// so it is drawn as the weights it moved and nothing else: never prose it did not write.
// Every row carries its accessible name; the glyphs are aria-hidden.
import type { BeatChange, BeatCompareRow } from "@gt/domain/partView";

import { Chip } from "../chip/Chip.tsx";
import { cx } from "../cx.ts";
import s from "./BeatCompare.module.css";

const GLYPH: Readonly<Record<BeatChange, string>> = { kept: "=", rewritten: "~", retimed: "↦", cut: "−", added: "+" };

export type BeatCompareProps =
  | { readonly label: string; readonly rows: readonly BeatCompareRow[] }
  | { readonly label: string; readonly weights: readonly { readonly cardId: string; readonly before: number; readonly after: number }[] };

const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const sec = (n: number): string => `${Math.round(n * 10) / 10}s`;

/** A row's accessible name: its change, where it sits, and a card move when there is one. */
export function rowName(r: BeatCompareRow): string {
  const at = r.before !== undefined && r.after !== undefined && r.before.at !== r.after.at ? `${r.before.at} to ${r.after.at}` : (r.after?.at ?? r.before?.at ?? "");
  const cards = r.change !== "cut" && r.change !== "added" && !same(r.cardsBefore, r.cardsAfter) ? ` · cards ${r.cardsBefore.join(", ") || "none"} to ${r.cardsAfter.join(", ") || "none"}` : "";
  return `${r.change} ${at}${cards}`;
}

function Cards({ r }: { readonly r: BeatCompareRow }) {
  const moved = r.change !== "cut" && r.change !== "added" && !same(r.cardsBefore, r.cardsAfter);
  const shown = r.change === "cut" ? r.cardsBefore : r.cardsAfter;
  if (!moved && shown.length === 0) return null;
  return (
    <span className={s.cards} aria-hidden="true">
      {moved && r.cardsBefore.map((c) => <Chip key={`b:${c}`} label={c} casing="lower" ghost />)}
      {moved && <span className={s.arrow}>→</span>}
      {shown.map((c) => (
        <Chip key={`a:${c}`} label={c} casing="lower" tone={moved ? "amber" : "neutral"} />
      ))}
    </span>
  );
}

export function BeatCompare(props: BeatCompareProps) {
  if ("weights" in props)
    return (
      <ul className={s.list} aria-label={props.label}>
        {props.weights.map((w) => (
          <li key={w.cardId} className={cx(s.row, w.after > w.before ? s.added : s.cut)} aria-label={`${w.cardId} ${sec(w.before)} to ${sec(w.after)}`}>
            <span className={s.glyph} aria-hidden="true">
              {w.after > w.before ? "+" : "−"}
            </span>
            <span className={s.tc} aria-hidden="true">
              {w.cardId}
            </span>
            <span className={s.w} aria-hidden="true">{`${sec(w.before)} → ${sec(w.after)}`}</span>
          </li>
        ))}
      </ul>
    );
  return (
    <ul className={s.list} aria-label={props.label}>
      {props.rows.map((r) => (
        <li key={r.key} className={cx(s.row, s[r.change])} data-change={r.change} aria-label={rowName(r)}>
          <span className={s.glyph} aria-hidden="true">
            {GLYPH[r.change]}
          </span>
          <span className={s.tc} aria-hidden="true">
            {r.before !== undefined && r.after !== undefined && r.before.at !== r.after.at ? `${r.before.at} → ${r.after.at}` : (r.after?.at ?? r.before?.at)}
          </span>
          <span className={s.body}>
            {(r.change === "rewritten" || r.change === "cut") && r.before !== undefined && <p className={s.old}>{r.before.text}</p>}
            {r.after !== undefined && <p className={s.line}>{r.after.text}</p>}
            <Cards r={r} />
          </span>
        </li>
      ))}
    </ul>
  );
}
