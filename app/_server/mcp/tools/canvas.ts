import type { McpToolSpec } from "../op.ts";

// THE SCOUT CANVAS ON THE AGENT DOOR (spark canvas-agent). An outside agent (`/canvas-agent`) reads the person's
// canvas messages and answers with turns the canvas renders: the /audio relay, over the canvas's own wire
// (app/(studio)/scout/canvas/_agent/kinds.ts).
//
//   canvas_inbox  LONG-POLL (read): the person's turns newer than `after`, each with its `here`.
//   canvas_view   (read) the scene, projected small: rivers, stations, counts, blockers, open packets; bounded.
//   canvas_guide  (read) the vocabulary a turn may use, derived from ../../(studio)/scout/canvas/_agent/kinds.ts.
//   canvas_turn   (launch, write) one agent turn through the canvas turn door; the answer names what it dropped.
//
// WP-1 fills both lists.

export const CANVAS_READ_OPS: readonly McpToolSpec[] = [];
export const CANVAS_LAUNCH_OPS: readonly McpToolSpec[] = [];
