"use client";

// THE CONVERSATION'S CLIENT (spark canvas-agent): the thread read through the server action `canvasThreadAct`, never
// router.refresh() - the canvas store is built once per mount from the page's view, and a chat turn must not
// rebuild the scene. The ledger's live feed (../../../../../_shell/liveFeed.ts openFeed, families ["canvas"]) is the
// advice to read again, from the head the last read answered; a 3 s backstop reads while a message waits for its
// answer (an agent's turn files a `canvas.turn`, which the feed carries; the backstop is for a dropped stream).
//
// An agent turn's view ops apply ONCE, when this page first sees the turn: the turns present at mount (and the
// scripted thread's) are marked applied without running, so a reload never replays a camera flight. The "show" chip
// re-applies a turn's ops on the person's press.

import { useCallback, useEffect, useRef, useState } from "react";

import { usePollBackstop } from "@gt/ui/freshness/useFreshness";

import { openFeed } from "../../../../../_shell/liveFeed.ts";
import { applyViews } from "../../../_agent/apply.ts";
import { fixtureThread } from "../../../_agent/fixtureThread.ts";
import type { AgentTurn, Answer, CanvasTurn, UserTurn, ViewOp } from "../../../_agent/kinds.ts";
import type { CanvasPresence, canvasNewThreadAct, canvasSayAct, canvasThreadAct } from "../../../_live/acts.ts";
import type { CanvasStore } from "../../store.ts";
import { hereOf } from "./here.ts";

/** Where the thread comes from: the ledger, or the scripted thread over the fixture's keys. */
export type ChatSource = "live" | "fixture";

/** The conversation's Server Actions, gathered by the page and handed over as a prop (a reference per action crosses,
 *  never the module: ../../../_port/wire.ts's shape), so no client module reaches the server's door. */
export type ChatActs = { readonly say: typeof canvasSayAct; readonly thread: typeof canvasThreadAct; readonly fresh: typeof canvasNewThreadAct };

export const PENDING_POLL_MS = 3_000;

export type Thread = {
  readonly turns: readonly CanvasTurn[];
  readonly presence: CanvasPresence | null;
  /** The last refusal of a read, a send or a new thread, in the side's words. */
  readonly error: string | null;
  readonly sending: boolean;
  /** View ops each agent turn named that this scene does not hold, by turn id. */
  readonly skipped: ReadonlyMap<string, readonly ViewOp[]>;
  /** The user turn still waiting on an answer. */
  readonly waiting: string | null;
  readonly send: (text: string) => Promise<boolean>;
  readonly answer: (a: Answer) => Promise<void>;
  readonly show: (t: AgentTurn) => void;
  readonly fresh: () => Promise<void>;
};

const newId = (): string => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);

/** The person's last message when no agent turn has come after it (a press on a proposal waits on nothing). */
function waitingOf(turns: readonly CanvasTurn[]): string | null {
  let said = -1;
  let answered = -1;
  turns.forEach((t, i) => {
    if (t.from === "agent") answered = i;
    else if (t.answer === undefined) said = i;
  });
  return said > answered ? (turns[said]?.id ?? null) : null;
}

/** Turns by id in order, a later copy of a turn replacing the earlier. */
function merge(a: readonly CanvasTurn[], b: readonly CanvasTurn[]): CanvasTurn[] {
  const seen = new Map<string, CanvasTurn>();
  for (const t of [...a, ...b]) seen.set(t.id, t);
  return [...seen.values()];
}

export function useThread(st: CanvasStore, source: ChatSource, acts: ChatActs): Thread {
  const live = source === "live";
  const [turns, setTurns] = useState<readonly CanvasTurn[]>(() => (live ? [] : fixtureThread(st.scene)));
  const [presence, setPresence] = useState<CanvasPresence | null>(live ? null : "listening");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [skipped, setSkipped] = useState<ReadonlyMap<string, readonly ViewOp[]>>(new Map());
  const [head, setHead] = useState<number | null>(null);
  const headRef = useRef<number | null>(null);
  const threadRef = useRef<string | null>(null);
  // The turns this page has seen: their view ops never run again on their own.
  const applied = useRef<Set<string> | null>(null);
  if (applied.current === null) applied.current = new Set(live ? [] : fixtureThread(st.scene).map((t) => t.id));

  const take = useCallback(
    (got: readonly CanvasTurn[]): void => {
      const seen = applied.current ?? new Set<string>();
      const ran = new Map<string, readonly ViewOp[]>();
      for (const t of got) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        if (t.from === "agent" && t.view !== undefined && t.view.length > 0) ran.set(t.id, applyViews(st, t.view));
      }
      if (ran.size > 0) setSkipped((m) => new Map([...m, ...ran]));
    },
    [st],
  );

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
      for (const x of t.turns) applied.current?.add(x.id);
      setTurns(t.turns);
    } else {
      take(t.turns);
      setTurns((was) => merge(was, t.turns));
    }
    threadRef.current = t.id;
    headRef.current = t.head;
    setHead((h) => (h === null ? t.head : h));
  }, [take, acts]);

  useEffect(() => {
    if (live) void read();
  }, [live, read]);

  // The feed opens once the first read has named the ledger's head.
  useEffect(() => (live && head !== null ? openFeed({ head, families: ["canvas"], refresh: () => void read(), fail: () => undefined }) : undefined), [live, head, read]);

  const waiting = waitingOf(turns);
  usePollBackstop(read, PENDING_POLL_MS, live && waiting !== null);

  const file = useCallback(
    async (turn: UserTurn): Promise<boolean> => {
      setTurns((was) => merge(was, [turn]));
      applied.current?.add(turn.id);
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

  const send = useCallback(
    async (text: string): Promise<boolean> => {
      setSending(true);
      try {
        return await file({ id: newId(), from: "user", at: new Date().toISOString(), text: text.trim(), here: hereOf(st) });
      } finally {
        setSending(false);
      }
    },
    [file, st],
  );

  const answer = useCallback(
    async (a: Answer): Promise<void> => {
      await file({ id: newId(), from: "user", at: new Date().toISOString(), here: hereOf(st), answer: a });
    },
    [file, st],
  );

  const show = useCallback(
    (t: AgentTurn): void => {
      if (t.view === undefined) return;
      const left = applyViews(st, t.view);
      setSkipped((m) => new Map([...m, [t.id, left]]));
    },
    [st],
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

  return { turns, presence, error, sending, skipped, waiting, send, answer, show, fresh };
}
