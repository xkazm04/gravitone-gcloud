"use client";

// THE TARGET'S SPEC PLATE (console direction): which hardware, its native size, its input and where the player sits,
// what the HUD's type comes to there, and what a portrait phone had to move. Read off ./devices.ts, never estimated.
import type { ReactNode } from "react";

import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import type { HudStyle } from "@gt/domain/gameLook";

import { DEVICES, reflowOf, typeOn, type DeviceId } from "./devices.ts";
import s from "./readout.module.css";

export function Readout({ device, hud, extra }: { readonly device: DeviceId; readonly hud: HudStyle | undefined; readonly extra?: ReactNode }) {
  const d = DEVICES[device];
  const t = typeOn(d, hud);
  const moved = device === "phone" ? reflowOf(hud) : [];
  return (
    <div className={s.plate} role="group" aria-label={`${d.name} spec`}>
      <span className={s.model}>{d.name}</span>
      <span className={s.spec}>
        {d.w} × {d.h} · {d.input} · {d.seat}
      </span>
      <span className={s.sizes}>
        <Tally value={`${t.subtitle} ${d.unit}`} label="subtitle" />
        <Tally value={`${t.speaker} ${d.unit}`} label="speaker" />
        <Tally value={`${t.choice} ${d.unit}`} label="choice" />
      </span>
      {moved.map((m) => (
        <span key={m} className={s.moved}>
          {m}
        </span>
      ))}
      {extra !== undefined && <span className={s.extra}>{extra}</span>}
    </div>
  );
}
