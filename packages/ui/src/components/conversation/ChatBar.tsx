"use client";

// A CHAT BAR (spark audio-compose-unify S3): the one line in to an agent - the Composer (../composer/Composer.tsx), who
// is listening as its lead (./Presence.tsx), and at most ONE row over the line for the surface's own control (the
// audio studio's Suno verdict bar). The row is a slot for a control; nothing here takes a sentence about the bar.
// The bar sends nothing itself: `onSend` is the page's, as the Composer's is.
import type { ReactNode } from "react";

import type { ChatPresence } from "@gt/domain/chat";

import { Composer, type ComposerProps } from "../composer/Composer.tsx";
import { Presence } from "./Presence.tsx";
import s from "./conversation.module.css";

export type ChatBarProps = Omit<ComposerProps, "lead"> & {
  /** Who is listening; null when the surface cannot tell (no chip is drawn). */
  readonly presence: ChatPresence | null;
  /** The skill that listens here, named while nobody does (./Presence.tsx). */
  readonly listener?: string;
  /** The surface's control row over the line (a verdict bar); a control, never a paragraph. */
  readonly tray?: ReactNode;
};

export function ChatBar({ presence, listener, tray, ...line }: ChatBarProps) {
  return (
    <div className={s.bar} data-role="composer-row">
      {tray !== undefined && tray !== null && <div className={s.tray}>{tray}</div>}
      <Composer {...line} {...(presence === null ? {} : { lead: <Presence presence={presence} {...(listener === undefined ? {} : { listener })} /> })} />
    </div>
  );
}
