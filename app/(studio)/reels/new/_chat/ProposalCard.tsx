"use client";

// A PROPOSAL on /reels/new (WP-C; drawn by the @gt/ui conversation shell's ProposalFrame since spark audio-compose-unify
// S3 WP7c): what changes over this surface's three verbs, and what Accept runs - the page's own act, the press then
// filed as the person's turn (accept-as-turn) with the card as it stands after it:
//
//   draft      the card's title, hook and path replaced; held to parseIdea first, refused in its sentence
//   moodboard  the receipt (the operator's ChatGPT seat, three image turns; no ceiling field - the seat takes none),
//              then its confirm launches the job; while the receipt stands, its confirm is the accept
//   create     the reel folder from the card, then its page
//
// The frame shows the outcome once answered, and a failure its own words.

import { useState } from "react";

import type { Receipt as ReceiptValue } from "@gt/domain/produce";
import { ProposalFrame } from "@gt/ui/components/conversation/ProposalFrame.tsx";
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

/** What a spend calls, as the frame's amber line: a moodboard's three image turns on the operator's seat. */
export const spendOf = (p: Proposal): string | null => (SPENDS(p) ? "ChatGPT seat · 3 image turns" : null);

type Outcome = Omit<Answer, "proposal">;

export function ProposalCard({ ctx, p }: { readonly ctx: ReelCtx; readonly p: Proposal }) {
  const [pressing, setPressing] = useState(false);
  const [receipt, setReceipt] = useState<{ readonly r: ReceiptValue; readonly at: number; readonly changes?: ReceiptChanges } | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const done = answerOf(ctx.thread.turns, p.id);

  const answer = async (o: Outcome, draft = ctx.draft): Promise<void> => ctx.thread.answer({ proposal: p.id, ...o }, draft);

  /** The moodboard's launch: no token answers the receipt; a token confirms it. */
  async function moodboard(token?: string): Promise<void> {
    if (p.verb !== "moodboard") return;
    const technique = p.input.technique;
    const transcript = ctx.draft.transcript;
    const r = await ctx.moodboard({
      draft: { title: ctx.draft.title, hook: ctx.draft.hook, path: ctx.draft.path, ...(transcript === undefined || transcript.trim() === "" ? {} : { transcript }) },
      ...(technique === undefined ? {} : { technique }),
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

  // While a receipt stands it is the accept (its confirm); the frame keeps Dismiss alone.
  const open = done === null;
  const held = open && receipt !== null;
  return (
    <ProposalFrame verb={p.verb} title={changeOf(p, ctx)} why={p.why} spends={spendOf(p)} answered={done} pressing={pressing} onDismiss={dismiss} {...(held ? {} : { onAccept: () => void accept() })}>
      {p.verb === "draft" && <p className={c.path}>{p.input.path}</p>}
      {held && <Receipt receipt={receipt.r} {...(receipt.changes === undefined ? {} : { changes: receipt.changes })} onConfirm={() => void confirm()} busy={pressing} {...(error === undefined ? {} : { error })} nowMs={receipt.at} />}
    </ProposalFrame>
  );
}
