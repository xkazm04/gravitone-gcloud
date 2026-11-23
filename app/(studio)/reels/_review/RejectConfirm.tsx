"use client";

// THE REJECT'S CONFIRM - the canvas reel sheet's and the verdict bar's drop: the count the dry plan answered
// (lib/reel/reject.ts), stated as the consequence before the press, then the press or the step back. A destructive
// confirm's statement of consequence is the work, not narration (CLAUDE.md, the standing exemptions).
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { RejectReport } from "@/lib/reel/reject";

import r from "./reject.module.css";

const gb = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`);

/** The consequence in the work's words: what goes, what stays. */
export function rejectConsequence(p: Pick<RejectReport, "deleted" | "bytes" | "slots">): string {
  const files = `${p.deleted.length} media ${p.deleted.length === 1 ? "file" : "files"} (${gb(p.bytes)})`;
  const slots = p.slots.length === 0 ? "" : ` and cancels ${p.slots.length} Calendar ${p.slots.length === 1 ? "slot" : "slots"}`;
  return `Deletes ${files}${slots}; keeps the idea, table, pages, verdicts and recipe.`;
}

export function RejectConfirm(p: { readonly plan: RejectReport; readonly pending: boolean; readonly error?: string; readonly onConfirm: () => void; readonly onCancel: () => void }) {
  return (
    <div className={r.confirm} role="group" aria-label="reject this reel">
      <p className={r.consequence}>
        <Chip label="frees" value={gb(p.plan.bytes)} tone="rose" casing="lower" />
        <span>{rejectConsequence(p.plan)}</span>
      </p>
      <div className={r.acts}>
        <Button label="reject for good" tone="rose" pending={p.pending} onPress={p.onConfirm} />
        <Button label="keep it" size="sm" disabled={p.pending} onPress={p.onCancel} />
      </div>
      {p.error !== undefined && <ErrorLine message={p.error} live />}
    </div>
  );
}
