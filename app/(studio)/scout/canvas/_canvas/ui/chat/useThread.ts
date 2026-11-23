"use client";

// THE CONVERSATION'S CLIENT (spark canvas-agent): the shared chat's thread client (../../../../../_chat/useChatThread.ts:
// the read through `canvasThreadAct`, the ledger's live feed on the `canvas` family, the 3 s backstop while a message
// waits) with what only the map has - the person's `here` on every turn they file, and an agent turn's view ops.
//
// An agent turn's view ops apply ONCE, when this page first sees the turn: the turns present at mount (and the
// scripted thread's) are marked applied without running, so a reload never replays a camera flight. The "show" chip
// re-applies a turn's ops on the person's press.

import { useCallback, useState } from "react";

import { newTurnId } from "../../../../../_chat/turns.ts";
import { useChatThread, type ChatSource } from "../../../../../_chat/useChatThread.ts";
import { applyViews } from "../../../_agent/apply.ts";
import { fixtureThread } from "../../../_agent/fixtureThread.ts";
import { CANVAS_CHAT, type AgentTurn, type Answer, type CanvasTurn, type ViewOp } from "../../../_agent/kinds.ts";
import type { CanvasPresence, canvasNewThreadAct, canvasSayAct, canvasThreadAct } from "../../../_live/acts.ts";
import type { CanvasStore } from "../../store.ts";
import { hereOf } from "./here.ts";

export type { ChatSource };
export { PENDING_POLL_MS } from "../../../../../_chat/useChatThread.ts";

/** The conversation's Server Actions, gathered by the page and handed over as a prop (a reference per action crosses,
 *  never the module: ../../../_port/wire.ts's shape), so no client module reaches the server's door. */
export type ChatActs = { readonly say: typeof canvasSayAct; readonly thread: typeof canvasThreadAct; readonly fresh: typeof canvasNewThreadAct };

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

export function useThread(st: CanvasStore, source: ChatSource, acts: ChatActs): Thread {
  const [sending, setSending] = useState(false);
  const [skipped, setSkipped] = useState<ReadonlyMap<string, readonly ViewOp[]>>(new Map());
  const scripted = useCallback(() => fixtureThread(st.scene), [st]);
  const onArrive = useCallback(
    (t: CanvasTurn): void => {
      if (t.from !== "agent" || t.view === undefined || t.view.length === 0) return;
      const left = applyViews(st, t.view);
      setSkipped((m) => new Map([...m, [t.id, left]]));
    },
    [st],
  );
  const core = useChatThread<CanvasTurn>({ source, acts, family: CANVAS_CHAT.family, scripted, onArrive });
  const { file } = core;

  const send = useCallback(
    async (text: string): Promise<boolean> => {
      setSending(true);
      try {
        return await file({ id: newTurnId(), from: "user", at: new Date().toISOString(), text: text.trim(), here: hereOf(st) });
      } finally {
        setSending(false);
      }
    },
    [file, st],
  );

  const answer = useCallback(
    async (a: Answer): Promise<void> => {
      await file({ id: newTurnId(), from: "user", at: new Date().toISOString(), here: hereOf(st), answer: a });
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

  return { turns: core.turns, presence: core.presence, error: core.error, sending, skipped, waiting: core.waiting, send, answer, show, fresh: core.fresh };
}
