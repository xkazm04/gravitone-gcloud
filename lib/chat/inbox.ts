// A SURFACE'S INBOX ON THE AGENT DOOR - the long-poll every chat surface's agent listens on (lifted from the scout
// canvas's gt_canvas inbox, 2026-11-22). It holds up to waitS seconds until a person's turn newer than `after` is in
// the ledger, polling the store every POLL_MS, and writes nothing: presence is the token's lastUsedAt, which every
// MCP call stamps (app/_server/chat/presence.ts).
import { randomBytes } from "node:crypto";

import { ok, type Result } from "@gt/domain/errors";
import type { Store } from "@gt/kernel/store";

import type { ChatSurface } from "../../app/(studio)/_chat/wire.ts";
import { chatEvents, latestThread, THREAD_SCAN, threadOfRow, threadTurns, type ChatLedgerEvent } from "./relay.ts";

export const POLL_MS = 500;
export const INBOX_WAIT_MAX_S = 25;
const MESSAGES_MAX = 50;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A turn a job filed (the moodboard's image turn, lib/producers/reelMoodboardActs.ts), not the agent's: it answers
 *  nobody, so a person's line before it still waits for the agent. */
export const jobFiled = (e: Pick<ChatLedgerEvent, "actor">): boolean => e.actor?.kind === "machine";

/** The thread's says that no agent turn follows: what waits for the agent. A job's turn is not an answer. */
export function unanswered(s: ChatSurface, events: readonly ChatLedgerEvent[]): ChatLedgerEvent[] {
  const lastTurn = events.reduce((m, e) => (e.type === s.events.turn && !jobFiled(e) ? Math.max(m, e.seq) : m), 0);
  return events.filter((e) => e.type === s.events.say && e.seq > lastTurn).sort((a, b) => a.seq - b.seq);
}

export type InboxArgs = { readonly after?: number | undefined; readonly waitS?: number | undefined };

/** The long-poll: what is new after `after` (none given: what waits in the current thread). */
export async function readInbox(store: Store, s: ChatSurface, a: InboxArgs, pollMs = POLL_MS): Promise<Result<{ readonly [k: string]: unknown }>> {
  const started = Date.now();
  const deadline = started + (a.waitS ?? 0) * 1000;
  let after = a.after;
  let found: ChatLedgerEvent[] = [];
  let head = 0;
  for (;;) {
    if (after === undefined) {
      const thread = latestThread(store, s);
      if (!thread.ok) return thread;
      const r = thread.value === null ? chatEvents(store, s, { types: [s.events.say], order: "desc", limit: 1 }) : chatEvents(store, s, { types: [s.events.say, s.events.turn], thread: thread.value, order: "desc", limit: THREAD_SCAN });
      if (!r.ok) return r;
      found = thread.value === null ? [] : unanswered(s, r.value.events).slice(0, MESSAGES_MAX);
      head = r.value.head;
      // Nothing waits: from here on, only what is newer than the ledger's head now.
      if (found.length === 0) after = head;
    } else {
      const r = chatEvents(store, s, { types: [s.events.say], after, order: "asc", limit: MESSAGES_MAX });
      if (!r.ok) return r;
      found = [...r.value.events];
      head = r.value.head;
    }
    const left = deadline - Date.now();
    if (found.length > 0 || left <= 0) break;
    await sleep(Math.min(pollMs, left));
  }
  const current = latestThread(store, s);
  if (!current.ok) return current;
  const messages = found.flatMap((e) => threadTurns(s, [e]).map((x) => ({ thread: threadOfRow(e), seq: x.seq, at: x.at, turn: x.turn })));
  const lastSeen = found.at(-1)?.seq;
  return ok({
    ...(current.value === null ? {} : { thread: current.value }),
    messages,
    head,
    // The `after` for the next call: past every message answered here, or the head when none came.
    next: lastSeen ?? Math.max(after ?? 0, head),
    ...(found.length >= MESSAGES_MAX ? { truncated: true } : {}),
    waitedMs: Date.now() - started,
  });
}

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";

/** An agent turn's id when the agent left it out: `a-<ms base36>-<4 random>`. */
export const agentTurnId = (nowMs: number): string => `a-${nowMs.toString(36)}-${[...randomBytes(4)].map((b) => BASE36[b % 36] ?? "0").join("")}`;
