"use client";

// The lines as the board's columns: each line's register and its words in full, which are what the ear is following, and
// the press that plays every voice on it. An audio tag is drawn apart from the words: it is how to say them.
import type { SlateRoundView } from "@gt/domain/voiceSlate";

import { AUDITION } from "../../keymap/auditionBindings.ts";
import { PlayMark } from "../audio/AudioPreview.tsx";
import { Chip } from "../chip/Chip.tsx";
import { Keycap } from "../keycaps/Keycaps.tsx";
import s from "./Audition.module.css";

const parts = (text: string): readonly string[] => text.split(/(\[[^\]]+\])/).filter((x) => x.trim() !== "");

export function AuditionHead({ round, line, running, canRun, onRun }: { readonly round: SlateRoundView; readonly line: number | null; readonly running: boolean; readonly canRun: boolean; readonly onRun: (line: number) => void }) {
  return (
    <thead>
      <tr>
        <th scope="col" className={s.corner}>
          voice
          {round.job?.dry === true && <Chip label="dry round · silence" tone="amber" ghost casing="lower" />}
        </th>
        {round.lines.map((l, i) => (
          <th key={l.register} scope="col" className={s.line} data-now={line === i ? "" : undefined}>
            <span className={s.register}>
              {l.register}
              {canRun && (
                <button type="button" className={s.run} aria-pressed={running && line === i} aria-label={`play every voice on ${l.register}`} onClick={() => onRun(i)}>
                  <PlayMark on={running && line === i} className={s.mark} />
                  all {line === i && <Keycap mode={AUDITION} verb="run-line" size="sm" />}
                </button>
              )}
            </span>
            <span className={s.words}>
              {parts(l.text).map((p, k) => (
                <span key={k} className={p.startsWith("[") ? s.cue : undefined}>
                  {p}
                </span>
              ))}
            </span>
          </th>
        ))}
        <th scope="col" className={s.verdictHead}>
          verdict
        </th>
      </tr>
    </thead>
  );
}
