"use client";

// THE LAST TURN, IN ONE LINE (spark games WP8, for the games room's top bar): where no transcript is drawn, the agent's
// newest words stand alone, cut to the line, and while the person's newest say has no answer after it, `say waits`
// beside them, naming what waits. The drawer's closed face (./ChatDrawer.tsx `last`) holds turns in full; this is the
// one row a bar over the work can afford.
import { Chip } from "../chip/Chip.tsx";
import s from "./conversation.module.css";

export type LastTurnProps = {
  /** The agent's newest words; null before its first turn. */
  readonly text: string | null;
  /** The person's newest say while no answer has come after it; null when nothing waits. */
  readonly waiting: string | null;
};

export function LastTurn({ text, waiting }: LastTurnProps) {
  return (
    <div className={s.last}>
      <span className={s.lastLine} data-role="agent-turn" aria-live="polite" {...(text === null ? { "data-empty": "" } : {})}>
        {text ?? "no turns yet"}
      </span>
      {waiting !== null && <Chip label="say waits" tone="amber" casing="lower" name={`waiting for an answer to: ${waiting}`} />}
    </div>
  );
}
