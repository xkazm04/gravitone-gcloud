import "server-only";

// THE CANVAS TURN DOOR - zod over the wire in ./kinds.ts (spark canvas-agent). A user turn is whole or refused; an
// agent turn keeps what parses and resolves, names what it cut in `dropped`, and has its tally rows filled from the
// scene. Proposal inputs parse through ../_port/inputs.ts PORT_INPUTS, the screen's own doors.
import { err, type Result } from "@gt/domain/errors";

import type { Scene } from "../_canvas/scene/types.ts";
import type { AgentTurn, Dropped, UserTurn } from "./kinds.ts";

/** WP-1 implements. */
export function parseUserTurn(_raw: unknown): Result<UserTurn> {
  return err("invalid", "canvas.say: the door is not built yet");
}

/** WP-1 implements. An empty-after-cuts agent turn is refused, not filed. */
export function parseAgentTurn(_raw: unknown, _scene: Scene): Result<{ readonly turn: AgentTurn; readonly dropped: readonly Dropped[] }> {
  return err("invalid", "canvas.turn: the door is not built yet");
}
