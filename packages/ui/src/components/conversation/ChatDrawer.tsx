"use client";

// A CHAT DRAWER (spark audio-compose-unify S3, for the song lab's bottom edge): the bar at the foot, the transcript in a
// drawer over it that opens and closes, and while closed the last turn alone, so what the agent said last stays in
// view with the work above it at full width. Nothing is unmounted by a close but the transcript itself; the bar and
// its draft live in the surface. Entrance-only motion: the opened drawer rises in.
import { useId, type ReactNode } from "react";

import { Toggle } from "../toggle/Toggle.tsx";
import s from "./conversation.module.css";

export type ChatDrawerProps = {
  readonly open: boolean;
  readonly onOpen: (open: boolean) => void;
  /** How many turns the transcript holds, on the toggle. */
  readonly count: number;
  /** The transcript (./Transcript.tsx), drawn while open. */
  readonly children: ReactNode;
  /** The last turn, drawn while closed; null before the first. */
  readonly last: ReactNode;
  /** The bar (./ChatBar.tsx), always drawn. */
  readonly bar: ReactNode;
  /** The region's accessible name. */
  readonly label?: string;
};

export function ChatDrawer({ open, onOpen, count, children, last, bar, label = "Conversation" }: ChatDrawerProps) {
  const id = useId();
  const body = open ? children : last;
  return (
    <section className={s.drawer} data-role="chat" data-open={open} aria-label={label}>
      <div className={s.drawerHead}>
        <Toggle label="conversation" on={open} onToggle={onOpen} count={count} controls={id} />
      </div>
      <div id={id} className={open ? s.drawerOpen : s.drawerLast}>
        {body}
      </div>
      {bar}
    </section>
  );
}
