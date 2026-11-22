"use client";

// A TRANSCRIPT (spark audio-compose-unify S3; lifted from the scout canvas column, app/(studio)/scout/canvas/_canvas/
// ui/chat/Column.tsx, and its /reels/new copy): the turns oldest first, the newest scrolled into view as it arrives.
// The person's line is drawn here, with the waiting mark while it is the last word; an agent turn is a frame whose
// body the surface draws (`agent`), because what an answer holds - places, pictures, a tally, a proposal - is the
// surface's vocabulary. A turn of the person's without words (a press on a proposal) draws nothing: its outcome is
// the proposal's own chip.
import { useEffect, useRef, type ReactNode } from "react";

import s from "./conversation.module.css";

/** What the transcript reads of a turn; a surface's own turn type carries more. */
export type TranscriptTurn = { readonly id: string; readonly from: "user" | "agent"; readonly text?: string };

export type TranscriptProps<T extends TranscriptTurn> = {
  readonly turns: readonly T[];
  /** The person's line no answer has come after (@gt/domain chat turns' waitingOf); its mark is drawn beside it. */
  readonly waiting: string | null;
  /** An agent turn's body, inside the frame. */
  readonly agent: (turn: T) => ReactNode;
  /** The person's line when it carries more than its words (a verdict's chips); default: the words. */
  readonly user?: (turn: T) => ReactNode;
  /** The region's accessible name. */
  readonly label?: string;
  /** Anything else that moves where the newest turn sits (a column whose height is measured a frame later). */
  readonly settle?: unknown;
};

export function Transcript<T extends TranscriptTurn>({ turns, waiting, agent, user, label = "conversation", settle }: TranscriptProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  const n = turns.length;
  // After the frame lays the turns out, so a column sized by a later measure still lands on the newest.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const l = list.current;
      if (l !== null) l.scrollTop = l.scrollHeight;
    });
    return () => cancelAnimationFrame(id);
  }, [n, settle]);
  return (
    <div ref={list} className={s.turns} role="log" aria-label={label}>
      {turns.map((t) => {
        if (t.from === "agent")
          return (
            <article key={t.id} className={s.agent} data-role="agent-turn" aria-label="agent">
              {agent(t)}
            </article>
          );
        const said = user === undefined ? t.text : user(t);
        if (said === undefined || said === null) return null;
        return (
          <div key={t.id} className={s.user} data-role="user-turn">
            <span className={s.said}>{said}</span>
            {waiting === t.id && <span className={s.pending} role="status" aria-label="waiting for an answer" />}
          </div>
        );
      })}
    </div>
  );
}
