import "server-only";

// IS AN AGENT LISTENING ON THE CANVAS? The /audio rule (app/(studio)/audio/studio/_live/presence.ts `presenceOf`): the
// outside agent's act-scope token stamps `lastUsedAt` on every MCP call, so presence is read from the store and
// written by nobody. Only the token's name differs: the canvas agent is `/canvas-agent`, not `/studio-agent`.
import { listTokens } from "@gt/kernel/token";

import { kernel } from "../../../../../lib/kernelStore.ts";
import { presenceOf, type Presence } from "../../../audio/studio/_live/presence.ts";

export const DEFAULT_CANVAS_AGENT_TOKEN_NAME = "canvas-agent";

/** The canvas agent's token name: GRAVITONE_CANVAS_AGENT_TOKEN_NAME, else `canvas-agent`. */
export function canvasAgentTokenName(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const v = env["GRAVITONE_CANVAS_AGENT_TOKEN_NAME"]?.trim();
  return v === undefined || v === "" ? DEFAULT_CANVAS_AGENT_TOKEN_NAME : v;
}

/** The store's answer now. A store that cannot be read reads as nobody listening (sending stays possible). */
export function readCanvasPresence(nowMs: number = Date.now()): Presence {
  const k = kernel();
  if (!k.ok) return "nobody";
  const r = k.value.store.read((x) => listTokens(x));
  return r.ok ? presenceOf(r.value, canvasAgentTokenName(), nowMs) : "nobody";
}
