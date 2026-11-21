"use server";

// THE CANVAS CONVERSATION'S SERVER ACTIONS (spark canvas-agent), through the one action core (app/_server/action.ts:
// the session principal first, then the input through the door): the person's turn into the ledger, the thread read
// back after a seq, a new thread. The column calls these; the agent answers over the MCP door
// (app/_server/mcp/tools/canvas.ts).
import { z } from "zod";

import { ok } from "@gt/domain/errors";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import { action } from "../../../../_server/action.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import { actorOf } from "../../../../../lib/principal.ts";
import { parseUserTurn } from "../_agent/door.ts";
import type { CanvasThread } from "../_agent/kinds.ts";
import { readCanvasPresence } from "./presence.ts";
import { appendCanvasSay, currentThread, newThread, readThread, type SayFiled } from "./thread.ts";

/** Whether an agent is listening: the act token's lastUsedAt, the /audio presence rule. */
export type CanvasPresence = "listening" | "nobody";

// The shape only: the canvas turn door (parseUserTurn) is what judges the turn.
const say = action("canvas say", z.strictObject({ turn: z.unknown() }), async (i, who) => {
  const k = kernel();
  if (!k.ok) return k;
  const actor = actorOf(who);
  const thread = currentThread(k.value.store, actor);
  if (!thread.ok) return thread;
  const turn = parseUserTurn(i.turn);
  if (!turn.ok) return turn;
  return appendCanvasSay(k.value.store, { thread: thread.value, turn: turn.value }, actor);
});

const read = action("canvas thread", z.strictObject({ after: z.number().int().min(0).optional() }), async (i, who) => {
  const k = kernel();
  if (!k.ok) return k;
  const thread = currentThread(k.value.store, actorOf(who));
  if (!thread.ok) return thread;
  const t = readThread(k.value.store, thread.value, i.after);
  return t.ok ? ok({ ...t.value, presence: readCanvasPresence() }) : t;
});

const fresh = action("canvas new thread", z.strictObject({}), async (_i, who) => {
  const k = kernel();
  if (!k.ok) return k;
  const t = newThread(k.value.store, actorOf(who), new Date());
  return t.ok ? ok({ thread: t.value }) : t;
});

export async function canvasSayAct(input: { readonly turn: unknown }): Promise<ActionResult<SayFiled>> {
  return say(input);
}

export async function canvasThreadAct(input: { readonly after?: number }): Promise<ActionResult<CanvasThread & { readonly presence: CanvasPresence }>> {
  return read(input);
}

export async function canvasNewThreadAct(): Promise<ActionResult<{ readonly thread: string }>> {
  return fresh({});
}
