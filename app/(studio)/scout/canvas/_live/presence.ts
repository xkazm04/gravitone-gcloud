import "server-only";

// IS AN AGENT LISTENING ON THE CANVAS? The shared chat's presence (app/_server/chat/presence.ts, the /audio rule: the
// act token's lastUsedAt) bound to the canvas's token: `/canvas-agent`, not `/studio-agent`.
import type { Presence } from "../../../audio/studio/_live/presence.ts";
import { agentTokenName, readChatPresence } from "../../../../_server/chat/presence.ts";
import { CANVAS_CHAT } from "../_agent/kinds.ts";

export const DEFAULT_CANVAS_AGENT_TOKEN_NAME = CANVAS_CHAT.token.name;

/** The canvas agent's token name: GRAVITONE_CANVAS_AGENT_TOKEN_NAME, else `canvas-agent`. */
export function canvasAgentTokenName(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return agentTokenName(CANVAS_CHAT, env);
}

/** The store's answer now. A store that cannot be read reads as nobody listening (sending stays possible). */
export function readCanvasPresence(nowMs: number = Date.now()): Presence {
  return readChatPresence(CANVAS_CHAT, nowMs);
}
