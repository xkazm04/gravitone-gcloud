"use client";

// THE CHANNEL EDITOR'S ROWS (spark games S3, the console direction): every one a label, a control and its value in
// plain sight. A stepped value (a face, a shape) turns on @gt/ui's Stepper and shows itself - a face drawn in that
// face; a range is the kit's Fader with its reading. A row a tweak moved is marked amber.
import { Fader } from "@gt/ui/components/fader/Fader.tsx";
import { Stepper } from "@gt/ui/components/seg/Stepper.tsx";

import type { RangeParam, StepParam } from "./params.ts";
import s from "./controls.module.css";

export function StepRow({ p, value, onChange, family, moved }: { readonly p: StepParam; readonly value: string; readonly onChange: (v: string) => void; readonly family?: string | undefined; readonly moved: boolean }) {
  const at = Math.max(0, p.options.indexOf(value));
  const turn = (by: number): void => onChange(p.options[(at + by + p.options.length) % p.options.length] ?? value);
  return (
    <div className={s.row} data-moved={moved ? "" : undefined}>
      <span className={s.label}>{p.label}</span>
      <Stepper label={p.label} valueText={p.show(value)} onPrev={() => turn(-1)} onNext={() => turn(1)} {...(family === undefined ? {} : { family })}>
        {p.show(value)}
      </Stepper>
    </div>
  );
}

export function RangeRow({ p, value, onChange, moved, name }: { readonly p: RangeParam; readonly value: number; readonly onChange: (v: number) => void; readonly moved: boolean; readonly name: string }) {
  return (
    <div className={s.row} data-moved={moved ? "" : undefined}>
      <span className={s.label}>{p.label}</span>
      <span className={s.range}>
        <Fader label={`${name} ${p.label}`} value={value} min={p.min} max={p.max} step={p.step} onChange={(v) => onChange(Math.min(p.max, Math.max(p.min, v)))} valueText={p.show(value)} />
        <b className={s.reading}>{p.show(value)}</b>
      </span>
    </div>
  );
}
