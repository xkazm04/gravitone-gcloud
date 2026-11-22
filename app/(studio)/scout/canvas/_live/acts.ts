"use server";

// THE CANVAS CONVERSATION'S SERVER ACTIONS (spark canvas-agent): the person's turn into the ledger, the thread read
// back after a seq, a new thread - the shared chat's three acts (app/_server/chat/acts.ts) over the canvas surface and
// its user-turn door. The column calls these; the agent answers over the MCP door (app/_server/mcp/tools/canvas.ts).
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { chatServerActs } from "../../../../_server/chat/acts.ts";
import type { ChatPresence, SayFiled } from "../../../_chat/wire.ts";
import { parseUserTurn } from "../_agent/door.ts";
import { CANVAS_CHAT, type CanvasThread, type CanvasTurn, type UserTurn } from "../_agent/kinds.ts";

/** Whether an agent is listening: the act token's lastUsedAt, the /audio presence rule. */
export type CanvasPresence = ChatPresence;

const acts = chatServerActs<UserTurn, CanvasTurn>(CANVAS_CHAT, "canvas", parseUserTurn);

export async function canvasSayAct(input: { readonly turn: unknown }): Promise<ActionResult<SayFiled>> {
  return acts.say(input);
}

export async function canvasThreadAct(input: { readonly after?: number }): Promise<ActionResult<CanvasThread & { readonly presence: CanvasPresence }>> {
  return acts.thread(input);
}

export async function canvasNewThreadAct(): Promise<ActionResult<{ readonly thread: string }>> {
  return acts.fresh();
}
