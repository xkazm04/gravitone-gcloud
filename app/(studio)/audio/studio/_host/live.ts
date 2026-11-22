// THE LIVE CONVERSATION'S STATE, SAID (spark audio-agent-studio, stage S2), pure: what the dock's pill
// reads, and a recorded message the door refused in one plain banner line (the ledger port keeps
// every studio event it could not read as a `refused` line of its conversation; never skipped).
import type { DockState } from "@gt/ui/components/dock/dock.ts";

import type { RefusedTurn } from "../_port/port.ts";

/** The dock's state: the offline preview first, then a pending answer, then whether anyone listens -
 *  nobody listening is `waiting`: the message may still be sent and waits in the inbox. */
export function dockStateOf(offline: boolean, thinking: boolean, presence: "listening" | "nobody"): DockState {
  if (offline) return "offline";
  if (thinking) return "thinking";
  return presence === "listening" ? "listening" : "waiting";
}

/** A message sent while nobody listens: it is in the inbox, waiting for /studio-agent to look. */
export const WAITING_LINE = "your message waits in the inbox for /studio-agent";

export function refusedLines(refused: readonly RefusedTurn[]): string | null {
  if (refused.length === 0) return null;
  const head = refused.length === 1 ? "1 message in this conversation could not be read" : `${refused.length} messages in this conversation could not be read`;
  const rows = refused.map((r) => `${r.from === "agent" ? "an answer from the agent" : "a message from you"} (ledger event ${r.seq}): ${r.reason}`);
  return `${head}: ${rows.join("; ")}`;
}

/** The conversation the studio shows: the named one, else the newest. Live, a named one the ledger has not heard of
 *  yet is a new song (its first message files it), and with no conversation at all the line starts one (`id` ""). */
export function shownSession<T extends { readonly id: string; readonly title: string; readonly turns: readonly unknown[] }>(sessions: readonly T[], named: string | null, live: boolean, fresh: string): T | { readonly id: string; readonly title: string; readonly turns: readonly [] } | undefined {
  const found = sessions.find((x) => x.id === named);
  if (found !== undefined) return found;
  if (live && named !== null) return { id: named, title: fresh, turns: [] };
  return sessions[0] ?? (live ? { id: "", title: fresh, turns: [] } : undefined);
}

/** The picker's options: each listed conversation once, and the shown one when the list does not hold it (a new song
 *  named in the URL). Shown by default - the newest - it is already listed: adding it again drew it twice (React's
 *  duplicate-key warning on every render of a plain /audio?s=compose, 2026-11-22). */
export function conversationOptions(sessions: readonly { readonly id: string; readonly title: string }[], shown: { readonly id: string; readonly title: string } | undefined): { readonly value: string; readonly label: string }[] {
  const listed = shown === undefined || shown.id === "" || sessions.some((x) => x.id === shown.id);
  return [...sessions.map((x) => ({ value: x.id, label: x.title })), ...(listed ? [] : [{ value: shown.id, label: shown.title }])];
}
