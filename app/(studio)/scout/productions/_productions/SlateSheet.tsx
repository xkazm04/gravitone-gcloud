"use client";

// A ROLE'S SLATES ON THE CASTING BOARD (spark game-engine WP-V2): the board a game casts on (@gt/ui Audition), over a
// production's record. What differs is the pick: a production casts a face and a voice together, so a pick here chooses
// the voice and the panel's lock casts it. Only the slate the open round hears can be picked from; the others are listened
// to and marked. A voice heard to the end of a clip is written to the round, where the lock looks for it.
import { useState, type ReactNode } from "react";

import type { CastRound, ProductionId, ProductionRole } from "@gt/domain/production";
import type { SlateMark, SlateRoundView } from "@gt/domain/voiceSlate";
import { Audition } from "@gt/ui/components/audition/Audition.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { LevelSheet } from "@gt/ui/components/sheet/LevelSheet.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { AUDITION } from "@gt/ui/keymap/auditionBindings";

import type { ProductionsPort } from "../_port/contract.ts";
import { failedJob, inFlight } from "./castJobs.tsx";
import type { Act } from "./RolesEditor.tsx";
import s from "./productions.module.css";

type SlateSheetProps = {
  readonly id: ProductionId;
  readonly title: string;
  readonly role: ProductionRole;
  readonly slates: readonly SlateRoundView[];
  readonly round: CastRound | undefined;
  /** The voice chosen for the lock. */
  readonly voice: string | undefined;
  readonly onVoice: (voiceId: string) => void;
  /** The role is cast, or the production has left casting: its slates are only listened to. */
  readonly locked: boolean;
  readonly port: ProductionsPort;
  readonly act: Act;
  /** The slate's launches, and the receipt one of them opened. */
  readonly acts: ReactNode;
  readonly receipt: ReactNode;
  readonly onClose: () => void;
};

/** The picked designed voice being made, or why it was not. */
function makingOf(round: CastRound | undefined) {
  const job = round?.createJob;
  const voiceId = round?.picks.voice;
  if (job === undefined || voiceId === undefined || (!inFlight(job) && !failedJob(job))) return undefined;
  return { voiceId, state: inFlight(job) ? ("running" as const) : ("failed" as const), ...(job.error === undefined ? {} : { error: job.error }) };
}

export function SlateSheet({ id, title, role, slates, round, voice, onVoice, locked, port, act, acts, receipt, onClose }: SlateSheetProps) {
  const [shown, setShown] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const slate = slates.find((x) => x.slateId === shown) ?? slates.at(-1);
  if (slate === undefined) return null;
  const open = round?.slateId === slate.slateId ? round : undefined;
  const onMark = (mark: SlateMark): Promise<string | undefined> => act(() => port.markVoice({ id, roleId: role.id, slateId: slate.slateId, ...mark }));
  const onPick = async (voiceId: string): Promise<string | undefined> => {
    onVoice(voiceId);
    return undefined;
  };
  const onHeard = (voiceId: string): void => {
    if (open === undefined || locked) return;
    void act(() => port.heard({ id, roundId: open.id, voiceId, at: new Date().toISOString() })).then(setError);
  };
  return (
    <LevelSheet trail={[{ label: title, onPress: onClose }]} here={`Casting ${role.name}`} mode={AUDITION} back="Casting" onClose={onClose}>
      <div className={s.sheet} data-role="slate-sheet">
        <div className={s.sheetTop}>
          {slates.length > 1 && <Seg label="slate" options={slates.map((x) => ({ value: x.slateId, label: `slate ${x.n}` }))} value={slate.slateId} onChange={setShown} />}
          <span className={s.sheetBrief}>{slate.brief}</span>
          {slate.job !== undefined && inFlight(slate.job) && slate.job.total > 0 && <Tally value={slate.job.done} of={slate.job.total} label="steps" />}
          {slate.creditsUsed > 0 && <Tally value={slate.creditsUsed} label="credits" />}
          {slate.unreadCalls > 0 && <Chip label="calls with no cost read" value={slate.unreadCalls} tone="amber" casing="lower" />}
          <span className={s.sheetActs}>{acts}</span>
        </div>
        {receipt}
        {slate.job?.error !== undefined && <ErrorLine message={slate.job.error} />}
        {error !== undefined && <ErrorLine message={error} live />}
        <Audition
          key={`${role.id}/${slate.slateId}`}
          who={role.name}
          round={slate}
          cast={open === undefined || voice === undefined ? undefined : { voiceId: voice, word: role.cast === undefined ? "picked" : "cast" }}
          making={makingOf(open)}
          heard={(open?.voices ?? []).filter((v) => v.heardAt !== undefined).map((v) => v.id)}
          onHeard={onHeard}
          onMark={locked ? undefined : onMark}
          onPick={locked || open === undefined ? undefined : onPick}
        />
      </div>
    </LevelSheet>
  );
}
