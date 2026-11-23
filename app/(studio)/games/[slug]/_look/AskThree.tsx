"use client";

// THE ASK FOR THREE NEW (spark games S3 WP-L2): one press that sends the agent a fixed direction - "three art styles",
// "three HUD styles" (./useLook.ts ASK_WORDS) - badged `asked` once it is filed and `answered` once a turn answers it.
// Shared by the room's Look department (./Look.tsx) and the new game's Look step (../../new/LookStep.tsx).
import { Button } from "@gt/ui/components/button/Button.tsx";

import type { LookAsk, LookState } from "./types.ts";

export function AskThree({ what, label, look, locked, onAsk }: { readonly what: LookAsk; readonly label: string; readonly look: Pick<LookState, "asking" | "asked" | "answered">; readonly locked: boolean; readonly onAsk: (what: LookAsk) => void }) {
  return (
    <Button
      label={label}
      size="sm"
      glyph="agent"
      disabled={locked || (look.asking !== null && look.asking !== what)}
      pending={look.asking === what}
      {...(look.answered.has(what) ? { badge: { label: "answered", tone: "emerald" as const } } : look.asked.has(what) ? { badge: { label: "asked", tone: "cyan" as const } } : {})}
      onPress={() => onAsk(what)}
    />
  );
}
