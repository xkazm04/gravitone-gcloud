"use client";

// A PROPOSAL CARD on /reels/new (WP-C; the canvas's card, ../../../scout/canvas/_canvas/ui/chat/ProposalCard.tsx, over
// this surface's three verbs): what changes, the agent's reason, Accept and Dismiss. Accept runs the page's own act
// and the press is filed as the person's turn (accept-as-turn), with the card as it stands after it:
//
//   draft      the card's title, hook and path replaced; held to parseIdea first, refused in its sentence
//   moodboard  the receipt (the operator's ChatGPT seat, three image turns), then its confirm launches the job
//   create     the reel folder from the card, then its page
//
// Once answered the card shows the outcome, and a failure its own words.

import { useState } from "react";

import type { Receipt as ReceiptValue } from "@gt/domain/produce";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Receipt } from "@gt/ui/components/produce/Receipt.tsx";
import { receiptChanges, type ReceiptChanges } from "@gt/ui/components/produce/produce.ts";

import { answerOf } from "../../../_chat/turns.ts";
import { applyDraft, ideaRefusal, slugShown } from "../_agent/draft.ts";
import { MOODBOARD_DEFAULT } from "../../../../../lib/reel/moodboard.ts";
import { SPENDS, type Answer, type Proposal } from "../_agent/kinds.ts";
import type { ReelCtx } from "./ctx.ts";
import c from "./chat.module.css";

/** What the proposal changes, in the work's words. */
export function changeOf(p: Proposal, ctx: Pick<ReelCtx, "draft">): string {
  switch (p.verb) {
    case "draft":
      return `${p.input.title} · ${p.input.hook}`;
    case "moodboard":
      return `3 concept images · ${p.input.technique ?? MOODBOARD_DEFAULT}`;
    case "create":
      return `/reels/${slugShown(ctx.draft)}`;
  }
}

const OUTCOME = { accepted: { label: "accepted", tone: "emerald" }, dismissed: { label: "dismissed", tone: "neutral" }, failed: { label: "failed", tone: "rose" } } as const;

type Outcome = Omit<Answer, "proposal">;

export function ProposalCard({ ctx, p }: { readonly ctx: ReelCtx; readonly p: Proposal }) {
  const [pressing, setPressing] = useState(false);
  const [receipt, setReceipt] = useState<{ readonly r: ReceiptValue; readonly at: number; readonly changes?: ReceiptChanges } | null>(null);
  const [ceiling, setCeiling] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const done = answerOf(ctx.thread.turns, p.id);
  const spends = SPENDS(p);

  const answer = async (o: Outcome, draft = ctx.draft): Promise<void> => ctx.thread.answer({ proposal: p.id, ...o }, draft);

  /** The moodboard's launch: no token answers the receipt; a token confirms it. */
  async function moodboard(token?: string): Promise<void> {
    if (p.verb !== "moodboard") return;
    const technique = p.input.technique;
    const pick = ctx.draft.pick;
    const r = await ctx.moodboard({
      draft: { title: ctx.draft.title, hook: ctx.draft.hook, path: ctx.draft.path },
      ...(technique === undefined ? {} : { technique }),
      ...(technique === "t3" && pick !== undefined ? { ref: pick.sha } : {}),
      proposal: p.id,
      ...(token === undefined ? {} : { token }),
    });
    if (!r.ok) {
      setReceipt(null);
      await answer({ outcome: "failed", error: r.error.error });
      return;
    }
    const a = r.value;
    if (a.kind === "receipt") setReceipt({ r: a.receipt, at: Date.now() });
    else if (a.kind === "stale") setReceipt({ r: a.fresh, at: Date.now(), ...(receipt === null ? {} : { changes: receiptChanges(receipt.r, a.fresh) }) });
    else {
      setReceipt(null);
      await answer({ outcome: "accepted" });
    }
  }

  async function accept(): Promise<void> {
    setPressing(true);
    setError(undefined);
    try {
      if (p.verb === "draft") {
        const next = applyDraft(ctx.draft, p.input);
        const refused = ideaRefusal(next);
        if (refused !== null) return await answer({ outcome: "failed", error: refused });
        ctx.setDraft(next);
        return await answer({ outcome: "accepted" }, next);
      }
      if (p.verb === "moodboard") return await moodboard();
      const made = await ctx.create(ctx.draft);
      if (made !== null) return await answer({ outcome: "failed", error: made });
      return await answer({ outcome: "accepted" });
    } finally {
      setPressing(false);
    }
  }

  const confirm = async (): Promise<void> => {
    if (receipt === null) return;
    setPressing(true);
    try {
      await moodboard(receipt.r.token);
    } finally {
      setPressing(false);
    }
  };

  const dismiss = (): void => {
    setReceipt(null);
    void answer({ outcome: "dismissed" });
  };

  return (
    <section className={c.proposal} data-role="proposal" data-verb={p.verb} aria-label={`proposal: ${p.verb}`}>
      <p className={c.change}>{changeOf(p, ctx)}</p>
      {p.verb === "draft" && <p className={c.path}>{p.input.path}</p>}
      {p.why !== "" && <p className={c.why}>{p.why}</p>}
      {spends && (
        <p className={c.cost}>
          <Chip label="spends" tone="amber" casing="lower" />
          <span>ChatGPT seat · 3 image turns</span>
        </p>
      )}
      {done === null && receipt === null && (
        <div className={c.acts}>
          <Button label="Accept" size="sm" tone={spends ? "amber" : "cyan"} solid pending={pressing} disabled={pressing} onPress={() => void accept()} />
          <Button label="Dismiss" size="sm" disabled={pressing} onPress={dismiss} />
        </div>
      )}
      {done === null && receipt !== null && (
        <>
          <Receipt receipt={receipt.r} {...(receipt.changes === undefined ? {} : { changes: receipt.changes })} ceiling={ceiling} onCeiling={setCeiling} onConfirm={() => void confirm()} busy={pressing} {...(error === undefined ? {} : { error })} nowMs={receipt.at} />
          <div className={c.acts}>
            <Button label="Dismiss" size="sm" disabled={pressing} onPress={dismiss} />
          </div>
        </>
      )}
      {done !== null && (
        <div className={c.acts}>
          <Chip label={OUTCOME[done.outcome].label} tone={OUTCOME[done.outcome].tone} dot={done.outcome !== "dismissed"} casing="lower" />
          {done.error !== undefined && <ErrorLine message={done.error} />}
        </div>
      )}
    </section>
  );
}
