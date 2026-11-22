// A THREAD'S PURE RULES, every chat surface's (lifted from the canvas's chat/useThread.ts, 2026-11-22): which line still
// waits on an answer, how a read merges into what the page holds, what the person answered a proposal, and a turn id.

import type { AnyTurn, Answer } from "./wire.ts";

/** The person's last message when no agent turn has come after it (a press on a proposal waits on nothing). */
export function waitingOf(turns: readonly AnyTurn[]): string | null {
  let said = -1;
  let answered = -1;
  turns.forEach((t, i) => {
    if (t.from === "agent") answered = i;
    else if (t.answer === undefined) said = i;
  });
  return said > answered ? (turns[said]?.id ?? null) : null;
}

/** Turns by id in order, a later copy of a turn replacing the earlier. */
export function merge<T extends AnyTurn>(a: readonly T[], b: readonly T[]): T[] {
  const seen = new Map<string, T>();
  for (const t of [...a, ...b]) seen.set(t.id, t);
  return [...seen.values()];
}

/** The person's last answer to proposal `id`, in the thread. */
export function answerOf(turns: readonly AnyTurn[], id: string): Answer | null {
  let a: Answer | null = null;
  for (const t of turns) if (t.from === "user" && t.answer?.proposal === id) a = t.answer;
  return a;
}

/** A fresh turn id (the door takes 1-64 of a-z, 0-9 and -). */
export const newTurnId = (): string => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
