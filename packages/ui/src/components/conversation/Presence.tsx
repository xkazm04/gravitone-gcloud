"use client";

// WHO IS LISTENING, as a composer's lead (moved from app/(studio)/_chat/Presence.tsx, spark audio-compose-unify S3): an
// agent's act token used in the last 90 s, or nobody - sending stays open either way, the message waits in the inbox.
// `listener` names the skill that listens on this surface; while nobody does, its Hint says how one starts.
import type { ChatPresence } from "@gt/domain/chat";

import { Chip } from "../chip/Chip.tsx";
import { Hint } from "../hint/Hint.tsx";
import s from "./conversation.module.css";

export type PresenceProps = {
  readonly presence: ChatPresence;
  /** The skill that listens here ("/studio-agent"); drawn only while nobody does. */
  readonly listener?: string;
};

export function Presence({ presence, listener }: PresenceProps) {
  if (presence === "listening") return <Chip label="listening" tone="emerald" dot casing="lower" />;
  return (
    <span className={s.presence}>
      <Chip label="nobody listening" ghost casing="lower" />
      {listener !== undefined && <Hint text={`start ${listener} in Claude Code`} name="who listens" />}
    </span>
  );
}
