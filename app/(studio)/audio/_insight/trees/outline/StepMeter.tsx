"use client";

// ONE DIMENSION AS A COMPACT METER - RubricCard's step row (@gt/ui audio/Rubric.tsx) shrunk to fit
// a tree-table row: the three-letter label, ten steps lit up to the score, the figure. A step
// pressed again clears the dimension (the card's rule). The steps are not tab stops: the row is,
// and the number row scores the active dimension, so a 149-row outline is not 4470 tab stops.
import { cx } from "@gt/ui/components/cx.ts";
import { SCORE_MAX, type DimScore } from "@gt/ui/components/audio/rubric.ts";

import s from "./outline.module.css";

const STEPS = Array.from({ length: SCORE_MAX }, (_, i) => i + 1);

export type StepMeterProps = {
  readonly d: DimScore;
  readonly title: string;
  readonly active: boolean;
  /** Its score is on its way to the store. */
  readonly busy?: boolean;
  readonly onScore: (dim: string, value: number | null) => void;
};

export function StepMeter({ d, title, active, busy = false, onScore }: StepMeterProps) {
  return (
    <span className={cx(s.meter, active && s.meterOn)} role="group" aria-label={`${title} ${d.label}`} aria-busy={busy || undefined}>
      <span className={s.meterName} aria-hidden="true">
        {d.short}
      </span>
      <span className={s.meterSteps}>
        {STEPS.map((v) => (
          <button
            key={v}
            type="button"
            tabIndex={-1}
            aria-pressed={d.value === v}
            aria-label={`${d.label} ${v}`}
            className={cx(s.mstep, d.value !== null && v <= d.value && s.mlit, d.value === v && s.mat)}
            onClick={() => onScore(d.dim, d.value === v ? null : v)}
          />
        ))}
      </span>
      <b className={cx(s.meterVal, d.value === null && s.dash)}>{d.value ?? "—"}</b>
    </span>
  );
}
