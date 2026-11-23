"use client";

// A PROPOSAL'S FRAME (spark audio-compose-unify S3; lifted from the scout canvas's ProposalCard and its /reels/new copy):
// one write an agent proposes, in the work's own words - what changes (`title`), the agent's reason, what it spends -
// then the owner's two acts, and once answered the outcome, a failure in its own words. What a surface adds to the
// proposal (a path, a receipt) is its body. The acts run nothing here: `onAccept` and `onDismiss` are the surface's,
// and the answer it files is what this frame reads back (`answered`).
import type { ReactNode } from "react";

import type { Answer } from "@gt/domain/chat";

import { Button } from "../button/Button.tsx";
import { Chip } from "../chip/Chip.tsx";
import { ErrorLine } from "../errorline/ErrorLine.tsx";
import s from "./conversation.module.css";

export type ProposalOutcome = Answer["outcome"];

export type ProposalFrameProps = {
  /** The proposal's verb (data-verb, and its accessible name: "proposal: <verb>"). */
  readonly verb: string;
  /** What changes, in the work's words. */
  readonly title: string;
  /** The agent's reason; nothing drawn when empty. */
  readonly why?: string;
  /** The vendors a spend calls ("ChatGPT seat · 3 image turns"); the accept act turns amber. */
  readonly spends?: string | null;
  /** The surface's own part of the proposal, between the reason and the acts. */
  readonly children?: ReactNode;
  /** The owner's answer, once filed; null while it waits. */
  readonly answered: Omit<Answer, "proposal"> | null;
  /** Absent: no accept act (the body holds the confirm, as a receipt does). */
  readonly onAccept?: () => void;
  readonly onDismiss: () => void;
  readonly acceptLabel?: string;
  readonly dismissLabel?: string;
  /** An act is in flight: accept pending, both off. */
  readonly pressing?: boolean;
  /** The outcome chips' words, where the acts are not accept and dismiss ("kept", "removed"). */
  readonly outcomeLabels?: Partial<Readonly<Record<ProposalOutcome, string>>>;
};

const OUTCOME = { accepted: { label: "accepted", tone: "emerald" }, dismissed: { label: "dismissed", tone: "neutral" }, failed: { label: "failed", tone: "rose" } } as const;

export function ProposalFrame({ verb, title, why = "", spends = null, children, answered, onAccept, onDismiss, acceptLabel = "Accept", dismissLabel = "Dismiss", pressing = false, outcomeLabels }: ProposalFrameProps) {
  return (
    <section className={s.proposal} data-role="proposal" data-verb={verb} aria-label={`proposal: ${verb}`}>
      <p className={s.change}>{title}</p>
      {why !== "" && <p className={s.why}>{why}</p>}
      {spends !== null && (
        <p className={s.cost}>
          <Chip label="spends" tone="amber" casing="lower" />
          <span>{spends}</span>
        </p>
      )}
      {children}
      {answered === null ? (
        <div className={s.acts}>
          {onAccept !== undefined && <Button label={acceptLabel} size="sm" tone={spends === null ? "cyan" : "amber"} solid pending={pressing} disabled={pressing} onPress={onAccept} />}
          <Button label={dismissLabel} size="sm" disabled={pressing} onPress={onDismiss} />
        </div>
      ) : (
        <div className={s.acts}>
          <Chip label={outcomeLabels?.[answered.outcome] ?? OUTCOME[answered.outcome].label} tone={OUTCOME[answered.outcome].tone} dot={answered.outcome !== "dismissed"} casing="lower" />
          {answered.error !== undefined && <ErrorLine message={answered.error} />}
        </div>
      )}
    </section>
  );
}
