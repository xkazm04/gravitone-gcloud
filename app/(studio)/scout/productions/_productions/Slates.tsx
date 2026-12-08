"use client";

// A ROLE'S SLATES IN THE CASTING PANEL (spark game-engine WP-V2): the newest in figures, the way onto the casting board, and
// the two launches a slate has - the seat writes one, the open round records it. Both are asked for here and confirmed on
// the panel's receipt. The board itself (./SlateSheet.tsx) is loaded when it is opened.
import type { ReactNode } from "react";

import type { CastJob, CastRound } from "@gt/domain/production";
import type { SlateRoundView } from "@gt/domain/voiceSlate";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import { JobLine, failedJob, inFlight } from "./castJobs.tsx";
import s from "./productions.module.css";

/** What the open round can still record of the newest slate; undefined when nothing. With no round open, opening one
 *  records it; a dry slate is silence, and is not recorded twice. */
export function recordLabel(last: SlateRoundView | undefined, round: CastRound | undefined): string | undefined {
  if (last === undefined || round === undefined || inFlight(round.voiceJob)) return undefined;
  if (last.job === undefined) return `Record slate ${last.n}`;
  return last.job.state === "done" && !last.job.dry && last.bill.characters > 0 ? "Record what is missing" : undefined;
}

export type SlateActsProps = {
  readonly slates: readonly SlateRoundView[];
  readonly round: CastRound | undefined;
  /** The seat writing the role's next slate. */
  readonly job: CastJob | undefined;
  readonly busy: boolean;
  /** Dry or live, for the writing alone: a slate is recorded as its round was opened. Absent where the panel shows it. */
  readonly mode?: ReactNode;
  readonly onWrite: () => void;
  readonly onRecord: () => void;
};

export function SlateActs({ slates, round, job, busy, mode, onWrite, onRecord }: SlateActsProps) {
  const last = slates.at(-1);
  const label = recordLabel(last, round);
  return (
    <>
      {job !== undefined && (inFlight(job) || failedJob(job)) && <JobLine label="writing the slate" job={job} />}
      {label !== undefined && <Button label={label} size="sm" tone="cyan" disabled={busy} onPress={onRecord} />}
      {mode}
      <Button label={last === undefined ? "Write a slate" : "Write another slate"} size="sm" disabled={busy || inFlight(job) || inFlight(last?.job)} onPress={onWrite} />
    </>
  );
}

export function SlateLine({ slates, chosen, onOpen }: { readonly slates: readonly SlateRoundView[]; /** The voice chosen for the lock, by name. */ readonly chosen: string | undefined; readonly onOpen: () => void }) {
  const last = slates.at(-1);
  if (last === undefined) return null;
  const ready = last.candidates.filter((c) => c.state === "ready").length;
  const failed = last.candidates.filter((c) => c.state === "failed").length;
  const kept = last.candidates.flatMap((c) => c.voices).filter((v) => v.mark?.verdict === "keep").length;
  return (
    <div className={s.row} data-slate={last.slateId}>
      <Button label={`Slate ${last.n}`} size="sm" tone="cyan" onPress={onOpen} />
      <Tally value={ready} of={last.candidates.length} label="voices ready" />
      {failed > 0 && <Chip label="failed" value={failed} tone="rose" casing="lower" />}
      {kept > 0 && <Chip label="kept" value={kept} tone="emerald" casing="lower" />}
      {last.job?.dry === true && <Chip label="dry" ghost casing="lower" />}
      {chosen !== undefined && <Chip label="picked" value={chosen} tone="emerald" casing="lower" />}
    </div>
  );
}
