"use client";

// A DEVICE REEL'S REJECT IN ITS SHEET (the owner, 2026-11-22: "If I delete the item from canvas in UI ... keep prompts
// as rejected path, delete media files to free disk"). The first press asks /reels' act for its count (dry), the
// confirm states it, the second press rejects: the same act and the same confirm as /reels/<slug>'s drop.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";

import type { RejectReport } from "@/lib/reel/reject";

import { RejectConfirm } from "../../../../../reels/_review/RejectConfirm.tsx";
import { rejectReel } from "../../acts.ts";
import type { Item } from "../../scene/types.ts";
import { useCanvasStore } from "../../useCanvas.ts";

export function ReelReject({ it }: { readonly it: Item }) {
  const st = useCanvasStore();
  const [plan, setPlan] = useState<RejectReport | null>(null);
  const [busy, setBusy] = useState(false);
  if (it.reel === undefined || it.reel.stage === "dropped") return null;

  const press = async (dry: boolean): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await rejectReel(st, it, dry);
      setPlan(dry ? r : null);
    } finally {
      setBusy(false);
    }
  };

  return plan === null ? (
    <Button label="reject reel" tone="rose" size="sm" pending={busy} onPress={() => void press(true)} />
  ) : (
    <RejectConfirm plan={plan} pending={busy} onConfirm={() => void press(false)} onCancel={() => setPlan(null)} />
  );
}
