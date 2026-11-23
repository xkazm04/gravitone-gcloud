import "server-only";

// IS AN AGENT LISTENING ON A SURFACE? The /audio rule (app/(studio)/audio/studio/_live/presence.ts `presenceOf`): the
// outside agent's act-scope token stamps `lastUsedAt` on every MCP call, so presence is read from the store and
// written by nobody. Each surface names its own token (../../(studio)/_chat/wire.ts CHAT_SURFACES[id].token).
import { listTokens } from "@gt/kernel/token";

import { kernel } from "../../../lib/kernelStore.ts";
import type { ChatPresence, ChatSurface } from "../../(studio)/_chat/wire.ts";
import { presenceOf } from "../../(studio)/audio/studio/_live/presence.ts";

/** A surface's agent token name: its env override, else its default. */
export function agentTokenName(s: ChatSurface, env: Readonly<Record<string, string | undefined>> = process.env): string {
  const v = env[s.token.env]?.trim();
  return v === undefined || v === "" ? s.token.name : v;
}

/** The store's answer now. A store that cannot be read reads as nobody listening (sending stays possible). */
export function readChatPresence(s: ChatSurface, nowMs: number = Date.now()): ChatPresence {
  const k = kernel();
  if (!k.ok) return "nobody";
  const r = k.value.store.read((x) => listTokens(x));
  return r.ok ? presenceOf(r.value, agentTokenName(s), nowMs) : "nobody";
}
