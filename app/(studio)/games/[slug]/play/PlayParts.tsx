"use client";

// THE PLAY-THROUGH'S PARTS: a screen's lines in order (a take plays where one is here; otherwise the line reads as
// text), its choices numbered as the keys take them (a choice the flags close stays visible, locked, with its
// condition), the ending banner, the flag state, and the path walked as pictures.
import { useState } from "react";

import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import type { Choice, Ending, Flag } from "@gt/domain/game";
import { holds, type FlagState, type Walk } from "@gt/domain/gamePlay";

import { setText, whenText } from "../_room/words.ts";
import type { PlayLine, PlayScreen } from "./playView.ts";
import p from "./play.module.css";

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

export function FlagPanel({ flags, state, changed }: { readonly flags: readonly Flag[]; readonly state: FlagState; readonly changed: ReadonlySet<string> }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={p.flags} aria-label="Flags">
      <button type="button" className={p.flagsHead} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        flags <b>{flags.length}</b>
        {changed.size > 0 && <span className={p.flagsChanged}>{changed.size} changed</span>}
        <span className={p.caret} aria-hidden="true">
          {open ? "−" : "+"}
        </span>
      </button>
      {open && (
        <dl className={p.flagList}>
          {flags.map((f) => (
            <div key={f.name} className={p.flag} data-changed={changed.has(f.name) ? "" : undefined} data-moved={state[f.name] !== f.initial ? "" : undefined}>
              <dt>{f.name}</dt>
              <dd>{String(state[f.name] ?? f.initial)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function PathStrip({ walk, screens, elsewhere, onJump }: { readonly walk: Walk; readonly screens: ReadonlyMap<string, PlayScreen>; readonly elsewhere: string; readonly onJump: (at: number) => void }) {
  return (
    <ol className={p.path} aria-label="Path walked">
      {walk.map((st, i) => {
        const s = screens.get(st.screen);
        const here = i === walk.length - 1;
        return (
          <li key={`${i}-${st.screen}`} className={p.step} data-here={here ? "" : undefined}>
            <button type="button" className={p.stepBtn} disabled={here} onClick={() => onJump(i)} aria-label={`${i + 1}. ${s?.title ?? st.screen}${st.via === undefined ? "" : `, by ${st.via.label}`}`}>
              {s?.picture !== undefined ? <Plate src={s.picture} alt="" width={160} lazy className={p.stepPic} /> : <PlateMissing label={s?.drawn === true ? elsewhere : "not drawn"} className={p.stepPic} />}
              <span className={p.stepNo}>{i + 1}</span>
            </button>
            {st.via !== undefined && i > 0 && <span className={p.stepVia}>{st.via.label}</span>}
          </li>
        );
      })}
    </ol>
  );
}
