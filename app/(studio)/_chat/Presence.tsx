"use client";

// WHO IS LISTENING, as the composer's lead: an agent's act token used in the last 90 s, or nobody (sending stays open).
import { Chip } from "@gt/ui/components/chip/Chip.tsx";

import type { ChatPresence } from "./wire.ts";

export function Presence({ presence }: { readonly presence: ChatPresence }) {
  return presence === "listening" ? <Chip label="listening" tone="emerald" dot casing="lower" /> : <Chip label="nobody listening" ghost casing="lower" />;
}
