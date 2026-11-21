"use server";

// THE CANVAS CONVERSATION'S SERVER ACTIONS (spark canvas-agent), through the one action core: the person's turn into
// the ledger, the thread read back after a seq, a new thread. The column calls these; the agent answers over the
// MCP door (app/_server/mcp/tools/canvas.ts). WP-1 implements the bodies.
import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { CanvasThread } from "../_agent/kinds.ts";
import type { SayFiled } from "./thread.ts";

/** Whether an agent is listening: the act token's lastUsedAt, the /audio presence rule. */
export type CanvasPresence = "listening" | "nobody";

export async function canvasSayAct(_input: { readonly turn: unknown }): Promise<ActionResult<SayFiled>> {
  return { ok: false, error: { error: "canvas say: not built yet", code: "unavailable" } };
}

export async function canvasThreadAct(_input: { readonly after?: number }): Promise<ActionResult<CanvasThread & { readonly presence: CanvasPresence }>> {
  return { ok: false, error: { error: "canvas thread: not built yet", code: "unavailable" } };
}

export async function canvasNewThreadAct(): Promise<ActionResult<{ readonly thread: string }>> {
  return { ok: false, error: { error: "canvas thread: not built yet", code: "unavailable" } };
}
