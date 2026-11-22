"use client";

// A SURFACE'S THREAD CLIENT (lifted from the canvas's chat/useThread.ts, 2026-11-22) - the thread read through the
// surface's Server Action, never router.refresh(): a page built once from its view must not rebuild on a chat turn.
// The ledger's live feed (../_shell/liveFeed.ts openFeed, the surface's family) is the advice to read again, from the
// head the last read answered; a 3 s backstop reads while a message waits for its answer (the feed carries the
// agent's turn; the backstop is for a dropped stream).
//
// A turn this page has not seen before reaches `onArrive` ONCE (the canvas applies its view ops there): the turns
// present at mount, and a scripted thread's, are marked seen without it, so a reload replays nothing.

import { useCallback, useEffect, useRef, useState } from "react";

import { usePollBackstop } from "@gt/ui/freshness/useFreshness";

import type { ActionResult } from "../../_server/actionCore.ts";
import { openFeed } from "../_shell/liveFeed.ts";
import { merge, waitingOf } from "./turns.ts";
import type { AnyTurn, ChatPresence, ChatRead, SayFiled } from "./wire.ts";

/** Where the thread comes from: the ledger, or a scripted thread over the fixture's keys. */
export type ChatSource = "live" | "fixture";

/** A surface's three Server Actions, handed over as a prop (a reference per action crosses, never the module). */
export type ChatActsOf<T> = {
  readonly say: (input: { readonly turn: unknown }) => Promise<ActionResult<SayFiled>>;
  readonly thread: (input: { readonly after?: number }) => Promise<ActionResult<ChatRead<T>>>;
  readonly fresh: () => Promise<ActionResult<{ readonly thread: string }>>;
};

export const PENDING_POLL_MS = 3_000;

export type ChatCore<T> = {
  readonly turns: readonly T[];
  readonly presence: ChatPresence | null;
  /** The last refusal of a read, a send or a new thread, in the side's words. */
  readonly error: string | null;
  /** The user turn still waiting on an answer. */
  readonly waiting: string | null;
  /** File one of the person's turns: shown at once, taken back when the side refuses it. */
  readonly file: (turn: T) => Promise<boolean>;
  readonly fresh: () => Promise<void>;
};

export type ChatOptions<T> = {
  readonly source: ChatSource;
  readonly acts: ChatActsOf<T>;
  /** The live feed's family (CHAT_SURFACES[id].family). */
  readonly family: string;
  /** The scripted thread, on the fixture side. */
  readonly scripted: () => readonly T[];
  /** A turn first seen after mount. */
  readonly onArrive?: (t: T) => void;
};

export function useChatThread<T extends AnyTurn>({ source, acts, family, scripted, onArrive }: ChatOptions<T>): ChatCore<T> {
  const live = source === "live";
  const [turns, setTurns] = useState<readonly T[]>(() => (live ? [] : scripted()));
  const [presence, setPresence] = useState<ChatPresence | null>(live ? null : "listening");
  const [error, setError] = useState<string | null>(null);
  const [head, setHead] = useState<number | null>(null);
  const headRef = useRef<number | null>(null);
  const threadRef = useRef<string | null>(null);
  const arrive = useRef(onArrive);
  useEffect(() => {
    arrive.current = onArrive;
  }, [onArrive]);
  // The turns this page has seen: they never reach onArrive.
  const seen = useRef<Set<string> | null>(null);
  if (seen.current === null) seen.current = new Set(live ? [] : scripted().map((t) => t.id));

  const read = useCallback(async (): Promise<void> => {
    const after = headRef.current;
    const r = await acts.thread(after === null ? {} : { after });
    if (!r.ok) {
      setError(r.error.error);
      return;
    }
    const t = r.value;
    setError(null);
    setPresence(t.presence);
    const first = after === null || threadRef.current !== t.id;
    if (first) {
      // The thread as it stood at mount (or a new thread begun elsewhere): seen, not replayed.
      for (const x of t.turns) seen.current?.add(x.id);
      setTurns(t.turns);
    } else {
      for (const x of t.turns) {
        if (seen.current?.has(x.id) === true) continue;
        seen.current?.add(x.id);
        arrive.current?.(x);
      }
      setTurns((was) => merge(was, t.turns));
    }
    threadRef.current = t.id;
    headRef.current = t.head;
    setHead((h) => (h === null ? t.head : h));
  }, [acts]);

  useEffect(() => {
    if (live) void read();
  }, [live, read]);

  // The feed opens once the first read has named the ledger's head.
  useEffect(() => (live && head !== null ? openFeed({ head, families: [family], refresh: () => void read(), fail: () => undefined }) : undefined), [live, head, read, family]);

  const waiting = waitingOf(turns);
  usePollBackstop(read, PENDING_POLL_MS, live && waiting !== null);

  const file = useCallback(
    async (turn: T): Promise<boolean> => {
      setTurns((was) => merge(was, [turn]));
      seen.current?.add(turn.id);
      if (!live) return true;
      const r = await acts.say({ turn });
      if (r.ok) {
        setError(null);
        return true;
      }
      setError(r.error.error);
      setTurns((was) => was.filter((t) => t.id !== turn.id));
      return false;
    },
    [live, acts],
  );

  const fresh = useCallback(async (): Promise<void> => {
    if (!live) {
      setTurns([]);
      return;
    }
    const r = await acts.fresh();
    if (!r.ok) {
      setError(r.error.error);
      return;
    }
    setTurns([]);
    threadRef.current = r.value.thread;
    setError(null);
  }, [live, acts]);

  return { turns, presence, error, waiting, file, fresh };
}
