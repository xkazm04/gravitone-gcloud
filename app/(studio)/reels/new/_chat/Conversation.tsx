"use client";

// THE NEW-REEL CONVERSATION (WP-C; on the @gt/ui conversation shell since spark audio-compose-unify S3 WP7c): the
// shell's Transcript (the person's lines, the agent's frames, newest in view) with this surface's pieces in each
// agent frame, and the shell's ChatBar at the foot with whoever is listening as its lead. Empty, it is the bar alone.

import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ChatBar } from "@gt/ui/components/conversation/ChatBar.tsx";
import { Transcript } from "@gt/ui/components/conversation/Transcript.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { ReelChatTurn } from "../_agent/kinds.ts";
import type { ReelCtx } from "./ctx.ts";
import { Pieces } from "./Pieces.tsx";
import c from "./chat.module.css";

/** The skill that answers here (.claude/skills/reel-agent). */
export const REEL_LISTENER = "/reel-agent";

export function Conversation({ ctx }: { readonly ctx: ReelCtx }) {
  const { thread } = ctx;
  const [line, setLine] = useState("");
  const send = async (): Promise<void> => {
    if (line.trim() === "") return;
    if (await thread.send(line, ctx.draft)) setLine("");
  };
  const agent = (t: ReelChatTurn) => (t.from === "agent" ? <Pieces ctx={ctx} turn={t} /> : null);
  return (
    <section className={c.column} aria-label="Conversation" data-role="chat">
      <div className={c.head}>
        <span className={c.grow} />
        {thread.turns.length > 0 && <Button label="new thread" size="sm" onPress={() => void thread.fresh()} />}
      </div>
      {thread.error !== null && (
        <div className={c.err}>
          <ErrorLine message={thread.error} live />
        </div>
      )}
      <Transcript turns={thread.turns} waiting={thread.waiting} agent={agent} />
      <div className={c.bar}>
        <ChatBar label="Message to the reel agent" value={line} onChange={setLine} onSend={() => void send()} sending={thread.sending} placeholder="a race of the countries that build the most ships" presence={thread.presence} listener={REEL_LISTENER} />
      </div>
    </section>
  );
}
