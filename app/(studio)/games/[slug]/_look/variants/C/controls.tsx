"use client";

// A CHANNEL STRIP'S CONTROLS (console direction): every one a row of label, control and its value in plain sight.
// A stepped value (a face, a shape) turns with ‹ › and shows itself - a face drawn in that face; a range is the kit's
// Fader with its reading; a colour is a swatch with its hex that opens the system picker (the alpha a proposal gave
// is kept). A row a tweak moved is marked amber.
import type { ReactNode } from "react";

import { Fader } from "@gt/ui/components/fader/Fader.tsx";

import type { RangeParam, StepParam } from "./params.ts";
import s from "./controls.module.css";

export function StepRow({ p, value, onChange, family, moved }: { readonly p: StepParam; readonly value: string; readonly onChange: (v: string) => void; readonly family?: string | undefined; readonly moved: boolean }) {
  const at = Math.max(0, p.options.indexOf(value));
  const turn = (by: number): void => onChange(p.options[(at + by + p.options.length) % p.options.length] ?? value);
  return (
    <div className={s.row} data-moved={moved ? "" : undefined}>
      <span className={s.label}>{p.label}</span>
      <div className={s.stepper} role="group" aria-label={`${p.label}: ${p.show(value)}`}>
        <button type="button" className={s.turn} onClick={() => turn(-1)} aria-label={`${p.label}: previous`}>
          ‹
        </button>
        <output className={s.value} style={family === undefined ? undefined : { fontFamily: family }}>
          {p.show(value)}
        </output>
        <button type="button" className={s.turn} onClick={() => turn(1)} aria-label={`${p.label}: next`}>
          ›
        </button>
      </div>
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

export function Swatch({ label, value, onChange, moved, name }: { readonly label: string; readonly value: string; readonly onChange: (v: string) => void; readonly moved: boolean; readonly name: string }) {
  const alpha = value.length === 9 ? value.slice(7) : "";
  return (
    <label className={s.swatch} data-moved={moved ? "" : undefined}>
      <i className={s.chipFill} style={{ background: value }} aria-hidden="true" />
      <span className={s.swLabel}>{label}</span>
      <code className={s.hex}>{value}</code>
      <input type="color" className={s.pick} value={value.slice(0, 7)} onChange={(e) => onChange(`${e.currentTarget.value}${alpha}`)} aria-label={`${name} ${label} colour ${value}`} />
    </label>
  );
}

/** A ‹ value › walker over anything in order (a screen, a line): the same turn as a stepped control, wider. */
export function Walker({ label, children, onPrev, onNext }: { readonly label: string; readonly children: ReactNode; readonly onPrev: () => void; readonly onNext: () => void }) {
  return (
    <div className={s.walker} role="group" aria-label={label}>
      <button type="button" className={s.turn} onClick={onPrev} aria-label={`${label}: previous`}>
        ‹
      </button>
      <span className={s.walkValue}>{children}</span>
      <button type="button" className={s.turn} onClick={onNext} aria-label={`${label}: next`}>
        ›
      </button>
    </div>
  );
}
