// A TARGET'S SPEC PLATE (spark games S3, the console direction): which hardware, its native size, its input and where
// its viewer sits, then the caller's measurements on it as stamps (`18 px subtitle`), what the target had to move as
// amber notes (`panel side → under the picture`), and at the far end the caller's own facts (a name, a tag, a count).
// The plate measures nothing itself: the caller reads its numbers off ./devices.ts, never estimated.
import type { ReactNode } from "react";

import { Tally } from "../tally/Tally.tsx";
import { DEVICES, type DeviceId } from "./devices.ts";
import s from "./Device.module.css";

export type ReadoutProps = {
  readonly device: DeviceId;
  readonly stamps?: readonly { readonly value: string; readonly label: string }[];
  readonly notes?: readonly string[];
  /** Facts at the far end: a name, a tag, a count. */
  readonly trail?: ReactNode;
};

export function Readout({ device, stamps = [], notes = [], trail }: ReadoutProps) {
  const d = DEVICES[device];
  return (
    <div className={s.plate} role="group" aria-label={`${d.name} spec`}>
      <span className={s.model}>{d.name}</span>
      <span className={s.spec}>
        {d.w} × {d.h} · {d.input} · {d.seat}
      </span>
      {stamps.length > 0 && (
        <span className={s.stamps}>
          {stamps.map((t) => (
            <Tally key={t.label} value={t.value} label={t.label} />
          ))}
        </span>
      )}
      {notes.map((n) => (
        <span key={n} className={s.note}>
          {n}
        </span>
      ))}
      {trail !== undefined && <span className={s.trail}>{trail}</span>}
    </div>
  );
}
