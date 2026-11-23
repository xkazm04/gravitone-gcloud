import "server-only";

// A SURFACE'S CONVERSATION ACTIONS, MADE ONCE (lifted from the scout canvas's _live/acts.ts, 2026-11-22): the person's
// turn into the ledger, the thread read back after a seq, a new thread - through the one action core (the session
// principal first, then the input through the door). A surface's "use server" module wraps these three in its own
// exported async functions; the surface's user-turn door is what judges the turn.
import { z } from "zod";

import { ok, type Result } from "@gt/domain/errors";

import { appendSay, currentThread, newThread, readThread } from "../../../lib/chat/relay.ts";
import { kernel } from "../../../lib/kernelStore.ts";
import { actorOf } from "../../../lib/principal.ts";
import type { AnyTurn, ChatRead, ChatSurface, SayFiled } from "../../(studio)/_chat/wire.ts";
import type { ActionResult } from "../actionCore.ts";
import { action } from "../action.ts";
import { readChatPresence } from "./presence.ts";

export type ChatServerActs<T> = {
  readonly say: (input: { readonly turn: unknown }) => Promise<ActionResult<SayFiled>>;
  readonly thread: (input: { readonly after?: number }) => Promise<ActionResult<ChatRead<T>>>;
  readonly fresh: () => Promise<ActionResult<{ readonly thread: string }>>;
};

/** The three acts of `s`, named `<name> say`, `<name> thread`, `<name> new thread`. */
export function chatServerActs<U extends AnyTurn & { readonly from: "user" }, T extends AnyTurn>(s: ChatSurface, name: string, parseUserTurn: (raw: unknown) => Result<U>): ChatServerActs<T> {
  // The shape only: the surface's turn door is what judges the turn.
  const say = action(`${name} say`, z.strictObject({ turn: z.unknown() }), async (i, who) => {
    const k = kernel();
    if (!k.ok) return k;
    const actor = actorOf(who);
    const thread = currentThread(k.value.store, s, actor);
    if (!thread.ok) return thread;
    const turn = parseUserTurn(i.turn);
    if (!turn.ok) return turn;
    return appendSay(k.value.store, s, { thread: thread.value, turn: turn.value }, actor);
  });

  const read = action(`${name} thread`, z.strictObject({ after: z.number().int().min(0).optional() }), async (i, who) => {
    const k = kernel();
    if (!k.ok) return k;
    const thread = currentThread(k.value.store, s, actorOf(who));
    if (!thread.ok) return thread;
    const t = readThread<T>(k.value.store, s, thread.value, i.after);
    return t.ok ? ok({ ...t.value, presence: readChatPresence(s) }) : t;
  });

  const fresh = action(`${name} new thread`, z.strictObject({}), async (_i, who) => {
    const k = kernel();
    if (!k.ok) return k;
    const t = newThread(k.value.store, s, actorOf(who), new Date());
    return t.ok ? ok({ thread: t.value }) : t;
  });

  return { say: (input) => say(input), thread: (input) => read(input), fresh: () => fresh({}) };
}
