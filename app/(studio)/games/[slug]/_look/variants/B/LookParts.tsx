"use client";

// THE DEPARTMENT'S TWO CONTROLS (look B): the approval of a proof, and the ask to the agent for three new. The ask is
// a direction on the relay (../../useLook.ts); in flight it is pending, sent it carries "asked", and a game another
// device owns cannot ask.
import { Button } from "@gt/ui/components/button/Button.tsx";

import type { LookAsk, LookProps } from "../../types.ts";

export function Approve({ on, onPress }: { readonly on: boolean; readonly onPress: () => void }) {
  return <Button label={on ? "approved" : "approve"} size="sm" tone={on ? "emerald" : "neutral"} onPress={onPress} />;
}

export function Ask({
  what,
  label,
  look,
  game,
  onAsk,
}: {
  readonly what: LookAsk;
  readonly label: string;
  readonly look: LookProps["look"];
  readonly game: LookProps["game"];
  readonly onAsk: (w: LookAsk) => void;
}) {
  return (
    <Button
      label={label}
      size="sm"
      glyph="agent"
      disabled={game.locked !== undefined || (look.asking !== null && look.asking !== what)}
      pending={look.asking === what}
      {...(look.asked.has(what) ? { badge: { label: "asked", tone: "emerald" as const } } : {})}
      onPress={() => onAsk(what)}
    />
  );
}
