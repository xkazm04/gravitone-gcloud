"use client";

// THE MIX LANE, DRAWN (spark audio-control WP3): the plan and the lane's state in, the rows, the bus, the effect picker,
// the transport and the render out. It holds no state of its own, so every state the lane can stand in (editable,
// read-only while a cut assembles, the render refused with the door's sentence, no render before the first cut) renders
// from props alone - tests/next-server/production-mix-lane.test.ts draws each one on the server.

import type { Ref } from "react";

import type { MixBus, MixPlan } from "@gt/domain/production.mix";
import type { Receipt as ReceiptValue, ReceiptMode } from "@gt/domain/produce";
import { TransportRow } from "@gt/ui/components/audio/TransportRow.tsx";
import type { EarState } from "@gt/ui/components/audio/useEar.ts";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { Receipt } from "@gt/ui/components/produce/Receipt.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";

import { BusPanel, SfxPicker, type SfxList } from "./MixLaneBus.tsx";
import { overridden, sfxRows, voiceRows, type BusKey, type LaneMode, type StripBlock } from "./MixLaneModel.ts";
import { ClipRow, MusicRow, PictureRow, RulerRow, type ClipRowActs } from "./MixLaneRows.tsx";
import s from "./MixLane.module.css";

export type DeskActs = ClipRowActs & {
  readonly playhead: (s: number) => void;
  readonly setBus: (bus: MixBus) => void;
  readonly resetBus: (key: BusKey) => void;
  readonly place: (takeId: string) => void;
};

export type DeskTransport = { readonly state: EarState; readonly clock: number; readonly failed: string | null; readonly onToggle: () => void; readonly onSeek: (s: number) => void; readonly onStop: () => void };

export type DeskRender = {
  readonly mode: ReceiptMode;
  readonly onMode: (m: ReceiptMode) => void;
  readonly busy: boolean;
  readonly launching?: ReceiptValue;
  readonly ceiling: string;
  readonly onCeiling: (t: string) => void;
  readonly onRender: () => void;
  readonly onConfirm: () => void;
  readonly onBack: () => void;
};

export type MixDeskProps = {
  readonly plan: MixPlan;
  readonly strip: readonly StripBlock[];
  readonly mode: LaneMode;
  readonly len: number;
  readonly playhead: number;
  readonly solo: ReadonlySet<string>;
  readonly sfx: SfxList;
  readonly video: Ref<HTMLVideoElement>;
  readonly acts: DeskActs;
  readonly transport: DeskTransport;
  readonly render: DeskRender;
  readonly error?: string;
};

export function MixDesk({ plan, strip, mode, len, playhead, solo, sfx, video, acts, transport, render, error }: MixDeskProps) {
  const ro = mode.readOnly;
  const rows = [...voiceRows(plan), ...sfxRows(plan)];
  return (
    <div className={s.lane} data-mix-lane={ro ? "read-only" : "open"} data-render={mode.render.kind}>
      <CapsHeading text="mix" variant="section" />
      <div className={s.grid}>
        <RulerRow len={len} playhead={playhead} onPlayhead={acts.playhead} />
        <PictureRow plan={plan} strip={strip} len={len} playhead={playhead} video={video} />
        {rows.map((c) => (
          <ClipRow key={c.id} clip={c} len={len} playhead={playhead} readOnly={ro} isSet={(k) => overridden(plan, c.id, k)} solo={solo.has(c.id)} acts={acts} />
        ))}
        <MusicRow plan={plan} len={len} playhead={playhead} solo={solo.has("music")} onSolo={(on) => acts.solo("music", on)} />
      </div>
      <BusPanel plan={plan} readOnly={ro} onSet={acts.setBus} onReset={acts.resetBus} />
      {!ro && <SfxPicker list={sfx} playhead={playhead} onPlace={acts.place} />}
      <TransportRow name="the mix" state={transport.state} clock={transport.clock} duration={len} failed={transport.failed} onToggle={transport.onToggle} onSeek={transport.onSeek} onStop={transport.onStop} />
      {mode.render.kind !== "hidden" && (
        <div className={s.foot} data-remix={mode.render.kind}>
          {mode.render.kind === "open" && <Seg label="mode" options={[{ value: "dry", label: "dry" }, { value: "live", label: "live" }]} value={render.mode} onChange={(m) => render.onMode(m as ReceiptMode)} />}
          <Button label={render.busy ? "Reading receipt" : "Render mix"} size="sm" tone="cyan" disabled={mode.render.kind === "refused" || ro || render.busy || render.launching !== undefined} onPress={render.onRender} />
        </div>
      )}
      {mode.render.kind === "refused" && <ErrorLine message={mode.render.why} />}
      {render.launching !== undefined && (
        <div className={s.lane}>
          <Receipt receipt={render.launching} ceiling={render.ceiling} onCeiling={render.onCeiling} onConfirm={render.onConfirm} busy={render.busy} nowMs={Date.parse(render.launching.readAt)} />
          <Button label="Back" size="sm" disabled={render.busy} onPress={render.onBack} />
        </div>
      )}
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}
