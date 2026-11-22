"use client";

// THE NEW-REEL CONVERSATION (WP-C): the person's lines and the agent's cards, newest in view, and the composer under
// them with whoever is listening as its lead. Empty, it is the composer alone.

import { useEffect, useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Composer } from "@gt/ui/components/composer/Composer.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { Presence } from "../../../_chat/Presence.tsx";
import type { ReelChatTurn } from "../_agent/kinds.ts";
import type { ReelCtx } from "./ctx.ts";
import { Pieces } from "./Pieces.tsx";
import c from "./chat.module.css";

function Turn({ ctx, t }: { readonly ctx: ReelCtx; readonly t: ReelChatTurn }) {
  if (t.from === "agent") {
    return (
      <article className={c.agent} data-role="agent-turn" aria-label="agent">
        <Pieces ctx={ctx} turn={t} />
      </article>
    );
  }
  // A press on a proposal is the card's outcome chip; it draws no line of its own.
  if (t.text === undefined) return null;
  return (
    <p className={c.user} data-role="user-turn">
      <span>{t.text}</span>
      {ctx.thread.waiting === t.id && <span className={c.pending} role="status" aria-label="waiting for an answer" />}
    </p>
  );
}

export function Conversation({ ctx }: { readonly ctx: ReelCtx }) {
  const { thread } = ctx;
  const [line, setLine] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const n = thread.turns.length;
  useEffect(() => {
    const l = list.current;
    if (l !== null) l.scrollTop = l.scrollHeight;
  }, [n]);
  const send = async (): Promise<void> => {
    if (line.trim() === "") return;
    if (await thread.send(line, ctx.draft)) setLine("");
  };
  return (
    <section className={c.column} aria-label="Conversation" data-role="chat">
      <div className={c.head}>
        <span className={c.grow} />
        {n > 0 && <Button label="new thread" size="sm" onPress={() => void thread.fresh()} />}
      </div>
      {thread.error !== null && (
        <div className={c.err}>
          <ErrorLine message={thread.error} live />
        </div>
      )}
      <div ref={list} className={c.turns}>
        {thread.turns.map((t) => (
          <Turn key={t.id} ctx={ctx} t={t} />
        ))}
      </div>
      <div className={c.composer} data-role="composer-row">
        <Composer label="Message to the reel agent" value={line} onChange={setLine} onSend={() => void send()} sending={thread.sending} placeholder="a race of the countries that build the most ships" {...(thread.presence === null ? {} : { lead: <Presence presence={thread.presence} /> })} />
      </div>
    </section>
  );
}
