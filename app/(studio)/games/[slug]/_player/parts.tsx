"use client";

// THE PLAYER'S SHARED PARTS (spark games S2 WP6b, moved under the player in S3 P0), for any variant to mount: a
// screen's lines in order (a take plays where one is here; otherwise the line reads as text), its choices numbered as
// the keys take them (a choice the flags close stays visible, locked, with its condition), and the ending banner. The
// owner's path and flags are ./OwnerDrawer.tsx.
import type { Choice, Ending } from "@gt/domain/game";
import { holds, type FlagState } from "@gt/domain/gamePlay";

import { setText, whenText } from "../_room/words.ts";
import type { PlayLine } from "./playView.ts";
import p from "./parts.module.css";

export function Lines({ lines, playing, onPlay, unheard }: { readonly lines: readonly PlayLine[]; readonly playing: string | null; readonly onPlay: (id: string) => void; readonly unheard: ReadonlySet<string> }) {
  if (lines.length === 0) return null;
  return (
    <ol className={p.lines}>
      {lines.map((l, i) => {
        const take = l.take !== undefined && !unheard.has(l.id);
        return (
          <li key={l.id} className={p.line} data-narrator={l.narrator ? "" : undefined} data-playing={playing === l.id ? "" : undefined} style={{ ["--i" as string]: i }}>
            <span className={p.speaker}>
              {l.speaker}
              {l.direction !== undefined && <span className={p.direction}>{l.direction}</span>}
            </span>
            <span className={p.words}>{l.text}</span>
            {take ? (
              <button type="button" className={p.playLine} onClick={() => onPlay(l.id)} aria-label={`${playing === l.id ? "stop" : "play"} ${l.speaker}: ${l.text}`}>
                {playing === l.id ? "■" : "▶"}
              </button>
            ) : (
              <span className={p.noTake}>{l.taken ? "take not here" : "no take"}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function Choices({ choices, state, onChoose }: { readonly choices: readonly Choice[]; readonly state: FlagState; readonly onChoose: (id: string) => void }) {
  let n = 0;
  return (
    <ol className={p.choices}>
      {choices.map((c) => {
        const open = c.when === undefined || holds(c.when, state);
        const key = open ? ++n : undefined;
        return (
          <li key={c.id} className={p.choiceItem}>
            <button type="button" className={p.choice} data-locked={open ? undefined : ""} disabled={!open} onClick={() => onChoose(c.id)} aria-keyshortcuts={key !== undefined && key <= 9 ? String(key) : undefined}>
              <span className={p.choiceKey} aria-hidden="true">
                {key ?? "·"}
              </span>
              <span className={p.choiceLabel}>{c.label}</span>
              <span className={p.choiceMarks}>
                {c.when !== undefined && <span className={p.cond}>{whenText(c.when)}</span>}
                {(c.sets ?? []).map((a) => (
                  <span key={`${a.flag}${a.op}`} className={p.cond} data-set="">
                    {setText(a)}
                  </span>
                ))}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function EndingBanner({ ending, onRestart }: { readonly ending: Ending; readonly onRestart: () => void }) {
  return (
    <div className={p.ending} data-kind={ending.kind}>
      <span className={p.endKind}>
        <i className={p.diamond} aria-hidden="true" />
        {ending.kind} ending
      </span>
      <span className={p.endName}>{ending.name}</span>
      <button type="button" className={p.restart} onClick={onRestart}>
        start again
      </button>
    </div>
  );
}
