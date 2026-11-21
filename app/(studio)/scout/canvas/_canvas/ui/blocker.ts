// THE NEXT BLOCKING POINT - what W and Shift+W do (the winner's map.js), lifted out of Canvas.tsx's key hook so the
// agent's `blocker` view op (../../_agent/apply.ts) calls the very function the key calls. The cursor is per store, as
// the hook's ref was: it walks the blocking points in their scene order and wraps.

import { flyBox } from "../render/camera.ts";
import { blockPoints } from "../scene/scopes.ts";
import type { CanvasStore } from "../store.ts";

const cursor = new WeakMap<CanvasStore, number>();

/** Fly to the next (1) or previous (-1) blocking point, pulse it and open its sheet. */
export function stepBlock(st: CanvasStore, d: number): void {
  const pts = blockPoints(st.scene);
  if (pts.length === 0) {
    st.say("0 waiting");
    return;
  }
  const at = ((cursor.get(st) ?? -1) + d + pts.length) % pts.length;
  cursor.set(st, at);
  const p = pts[at];
  if (p === undefined) return;
  const t = p.scope.ref;
  flyBox(st, t.bx - 120, t.by - 90, t.bx + t.bw + 120, t.by + t.bh + 90, 3, 1.6);
  st.set("pulse", { x: t.x, y: t.y, t0: performance.now() + 500 });
  st.openSheet(p.scope);
}
