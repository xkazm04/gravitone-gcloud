"use client";

// ONE AGENT TURN IN THE LAB'S TRANSCRIPT (spark audio-compose-unify S3; it replaced the director's band,
// @gt/ui songlab/DirectorBand.tsx): its time and line, its own RAN and LEARNED (each a toggle with its count over
// act / line rows, the band's popover rows), and its proposals - a rule, a launch, a post run - each a
// ProposalFrame the owner keeps or removes. Keeping runs the act on the server; the agent never keeps.
// A refused press is said verbatim under its proposal and the acts stay open for another try.
import { useState } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ProposalFrame } from "@gt/ui/components/conversation/ProposalFrame.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";
import type { DetailItem, ProposalView } from "@gt/ui/components/songlab/songlab.ts";

import type { LabAnswerView, LabTurnView } from "./_port/port.ts";
import s from "./Conversation.module.css";

export type Press = { readonly kind: "pending" } | { readonly kind: "refused"; readonly reason: string };

const OUTCOMES = { accepted: "kept", dismissed: "dropped" } as const;

function Items({ id, items }: { readonly id: string; readonly items: readonly DetailItem[] }) {
  return (
    <ul id={id} className={s.items}>
      {items.map((it, i) => (
        <li key={`${it.k}-${i}`} className={s.item}>
          <span className={s.k}>{it.k}</span>
          <span>{it.line}</span>
        </li>
      ))}
    </ul>
  );
}

export type LabTurnProps = {
  readonly turn: LabAnswerView;
  readonly presses: Readonly<Record<string, Press>>;
  readonly onKeep: (p: ProposalView) => void;
  readonly onDrop: (p: ProposalView) => void;
};

export function LabTurn({ turn, presses, onKeep, onDrop }: LabTurnProps) {
  const [open, setOpen] = useState<"ran" | "learned" | null>(null);
  const lists = { ran: turn.ran, learned: turn.learned } as const;
  const listId = `${turn.id}-${open ?? "none"}`;
  return (
    <>
      <p className={s.line}>
        {turn.at !== "" && <time className={s.at}>{turn.at}</time>}
        {turn.text}
      </p>
      {(turn.ran.length > 0 || turn.learned.length > 0) && (
        <div className={s.lists}>
          {(["ran", "learned"] as const).map((k) =>
            lists[k].length === 0 ? null : <Toggle key={k} label={k} on={open === k} onToggle={(on) => setOpen(on ? k : null)} count={lists[k].length} controls={`${turn.id}-${k}`} />,
          )}
        </div>
      )}
      {open !== null && <Items id={listId} items={lists[open]} />}
      {turn.proposals.map((p) => {
        const press = presses[p.id];
        return (
          <ProposalFrame
            key={p.id}
            verb={p.kind}
            title={p.label}
            why={p.why}
            answered={p.state === "kept" ? { outcome: "accepted" } : p.state === "dropped" ? { outcome: "dismissed" } : null}
            onAccept={() => onKeep(p)}
            onDismiss={() => onDrop(p)}
            acceptLabel="Keep"
            dismissLabel="Remove"
            pressing={press?.kind === "pending"}
            outcomeLabels={OUTCOMES}
          >
            {press?.kind === "refused" && <ErrorLine message={press.reason} live />}
          </ProposalFrame>
        );
      })}
    </>
  );
}

export type LabLastProps = {
  /** The newest answer and the directions after it (./_port/director.ts lastOf). */
  readonly turns: readonly LabTurnView[];
  readonly waiting: string | null;
  /** Proposals of the whole thread still waiting for keep or remove. */
  readonly open: number;
  readonly onOpen: () => void;
};

/** The drawer's closed face: one row - the newest line, the open proposals as a door into the drawer, what was said since. */
export function LabLast({ turns, waiting, open, onOpen }: LabLastProps) {
  const answer = turns.find((t): t is LabAnswerView => t.from === "agent");
  return (
    <div className={s.last} data-role="sl-last">
      {answer !== undefined && (
        <p className={s.lastLine}>
          {answer.at !== "" && <time className={s.at}>{answer.at}</time>}
          {answer.text}
        </p>
      )}
      {open > 0 && <Chip label="proposals" value={open} tone="cyan" casing="lower" onPress={onOpen} name={`${open} proposals to keep or remove`} />}
      {turns.map((t) =>
        t.from === "user" ? (
          <span key={t.id} className={s.lastSay} data-role="user-turn">
            {t.text}
            {t.id === waiting && <span className={s.wait} role="status" aria-label="waiting for an answer" />}
          </span>
        ) : null,
      )}
    </div>
  );
}
