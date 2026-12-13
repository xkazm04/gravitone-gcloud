"use client";

// THE MIX LANE'S BUS AND EFFECT PICKER (spark audio-control WP3): the production's duck, bed level and loudness target as
// faders with their numbers (loudness delivered to a number, LUFS and true peak), each with `auto` while it is an
// override; and the sound store's effects, one placed at the playhead per press.

import { useState } from "react";

import type { MixBus, MixPlan } from "@gt/domain/production.mix";
import { MIX_LIMITS } from "@gt/domain/production.mix.machine";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Fader } from "@gt/ui/components/fader/Fader.tsx";
import { Select } from "@gt/ui/components/field/Field.tsx";

import type { SfxCandidate } from "../_port/contract.ts";
import { busOverridden, dbText, secText, type BusKey } from "./MixLaneModel.ts";
import s from "./MixLane.module.css";

const L = MIX_LIMITS;
const fixed = (n: number, d: number): string => (n < 0 ? `−${Math.abs(n).toFixed(d)}` : n.toFixed(d));

type Knob = { readonly key: BusKey; readonly cap: string; readonly value: number; readonly min: number; readonly max: number; readonly step: number; readonly text: string; readonly next: (v: number) => MixBus };

function knobsOf(bus: MixPlan["bus"]): readonly Knob[] {
  const { duck, loudness } = bus;
  return [
    { key: "duck", cap: "duck ratio", value: duck.ratio, min: L.duckRatio.min, max: L.duckRatio.max, step: 0.5, text: `${duck.ratio}:1`, next: (ratio) => ({ duck: { ...duck, ratio } }) },
    { key: "duck", cap: "duck attack", value: duck.attackMs, min: L.duckAttackMs.min, max: L.duckAttackMs.max, step: 1, text: `${duck.attackMs} ms`, next: (attackMs) => ({ duck: { ...duck, attackMs } }) },
    { key: "duck", cap: "duck release", value: duck.releaseMs, min: L.duckReleaseMs.min, max: L.duckReleaseMs.max, step: 10, text: `${duck.releaseMs} ms`, next: (releaseMs) => ({ duck: { ...duck, releaseMs } }) },
    { key: "bedDb", cap: "bed", value: bus.bedDb, min: L.bedDb.min, max: L.bedDb.max, step: 0.5, text: dbText(bus.bedDb), next: (bedDb) => ({ bedDb }) },
    { key: "loudness", cap: "target", value: loudness.lufs, min: L.lufs.min, max: L.lufs.max, step: 0.5, text: `${fixed(loudness.lufs, 1)} LUFS`, next: (lufs) => ({ loudness: { ...loudness, lufs } }) },
    { key: "loudness", cap: "true peak", value: loudness.tpDb, min: L.tpDb.min, max: L.tpDb.max, step: 0.1, text: `${fixed(loudness.tpDb, 1)} dBTP`, next: (tpDb) => ({ loudness: { ...loudness, tpDb: Math.round(tpDb * 10) / 10 } }) },
  ];
}

export function BusPanel({ plan, readOnly, onSet, onReset }: { readonly plan: MixPlan; readonly readOnly: boolean; readonly onSet: (bus: MixBus) => void; readonly onReset: (key: BusKey) => void }) {
  return (
    <div className={s.bus} data-mix-row="bus" role="group" aria-label="bus">
      {knobsOf(plan.bus).map((k) => (
        <div className={s.knob} key={k.cap}>
          <div className={s.ctl}>
            <span className={s.cap}>{k.cap}</span>
            <span className={s.val}>{k.text}</span>
            {busOverridden(plan, k.key) && (readOnly ? <Chip label="set" casing="lower" ghost name={`${k.cap} set by hand`} /> : <Chip label="auto" casing="lower" name={`${k.cap} back to automatic`} onPress={() => onReset(k.key)} />)}
          </div>
          <Fader label={k.cap} value={k.value} min={k.min} max={k.max} step={k.step} onChange={(v) => onSet(k.next(v))} valueText={k.text} disabled={readOnly} />
        </div>
      ))}
    </div>
  );
}

/** The store's effects: `undefined` while they are read, a string when the read failed (verbatim). */
export type SfxList = readonly SfxCandidate[] | string | undefined;

export function SfxPicker({ list, playhead, onPlace }: { readonly list: SfxList; readonly playhead: number; readonly onPlace: (takeId: string) => void }) {
  const [picked, setPicked] = useState<string | undefined>();
  if (list === undefined) return null;
  if (typeof list === "string") return <ErrorLine message={list} />;
  if (list.length === 0) return <Empty label="no sound effects in the store" compact />;
  const takeId = picked ?? list[0]?.takeId ?? "";
  return (
    <div className={s.foot} data-sfx-picker={list.length}>
      <Chip label="sfx" tone="amber" casing="lower" />
      <Select label="sound effect" options={list.map((c) => ({ value: c.takeId, label: `${c.prompt}${c.durS === undefined ? "" : ` · ${secText(c.durS)}`}` }))} value={takeId} onChange={setPicked} />
      <Button label={`Place at ${secText(playhead)}`} size="sm" tone="amber" disabled={takeId === ""} onPress={() => onPlace(takeId)} />
    </div>
  );
}
