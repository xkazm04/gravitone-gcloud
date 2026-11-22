"use client";

// THE NEW-REEL THREAD'S CLIENT (WP-C): the shared chat's thread client (../../../_chat/useChatThread.ts) with this
// surface's `here` - the draft card as the person sees it - on every turn they file, a press on a proposal included,
// so the card a reload shows is the one the last turn carried (./../_agent/draft.ts draftOfThread).

import { useCallback, useState } from "react";

import { newTurnId } from "../../../_chat/turns.ts";
import { useChatThread, type ChatActsOf, type ChatCore, type ChatSource } from "../../../_chat/useChatThread.ts";
import { fixtureReelThread } from "../_agent/fixtureThread.ts";
import { REEL_CHAT, type Answer, type Draft, type ReelChatTurn } from "../_agent/kinds.ts";

export type ReelChatActs = ChatActsOf<ReelChatTurn>;

export type ReelThread = Omit<ChatCore<ReelChatTurn>, "file"> & {
  readonly sending: boolean;
  readonly send: (text: string, draft: Draft) => Promise<boolean>;
  /** The person's press on a proposal, with the card as it stands after the press. */
  readonly answer: (a: Answer, draft: Draft) => Promise<void>;
};

export function useReelThread(source: ChatSource, acts: ReelChatActs): ReelThread {
  const [sending, setSending] = useState(false);
  const core = useChatThread<ReelChatTurn>({ source, acts, family: REEL_CHAT.family, scripted: fixtureReelThread });
  const { file } = core;

  const send = useCallback(
    async (text: string, draft: Draft): Promise<boolean> => {
      setSending(true);
      try {
        return await file({ id: newTurnId(), from: "user", at: new Date().toISOString(), text: text.trim(), here: { draft } });
      } finally {
        setSending(false);
      }
    },
    [file],
  );

  const answer = useCallback(
    async (a: Answer, draft: Draft): Promise<void> => {
      await file({ id: newTurnId(), from: "user", at: new Date().toISOString(), here: { draft }, answer: a });
    },
    [file],
  );

  return { turns: core.turns, presence: core.presence, error: core.error, waiting: core.waiting, fresh: core.fresh, sending, send, answer };
}
