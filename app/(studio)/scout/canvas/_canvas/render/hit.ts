// HIT TESTING - what is under a screen point. The canvas is lanes at every level (./lanes.ts, ./continent.ts), and
// every lane, row, basin title and chip pushes its own box into the frame's hot list as it is drawn; the last one drawn
// is on top. Nothing outside those boxes answers.

import type { Hit } from "../scene/types.ts";
import type { CanvasStore } from "../store.ts";
import type { Hot, MapHit } from "./state.ts";

export type Pick = { readonly hit: MapHit; readonly soft: boolean };

const P = (hit: MapHit): Pick => ({ hit, soft: false });

export function pickAt(st: CanvasStore, hot: readonly Hot[], sxp: number, syp: number): Pick | null {
  for (let i = hot.length - 1; i >= 0; i--) {
    const h = hot[i];
    if (h !== undefined && sxp >= h.x && sxp <= h.x + h.w && syp >= h.y && syp <= h.y + h.h) return P(h.hit);
  }
  return null;
}

/** A canvas hit as the store names it: the cloud is no place; a slot stands for its port's scheduling weir. */
export function toHit(st: CanvasStore, h: MapHit | null): Hit | null {
  if (h === null || h.type === "night") return null;
  if (h.type === "slot") {
    const port = st.scene.chanById.get(h.ref.channel)?.port ?? null;
    return port === null ? null : { type: "block", kind: "slot", scope: { type: "port", ref: port } };
  }
  return h;
}

/** What is under a screen point (canvas px), as the store names it. */
export function hitAt(st: CanvasStore, hot: readonly Hot[], px: number, py: number): Hit | null {
  const p = pickAt(st, hot, px, py);
  return p === null ? null : toHit(st, p.hit);
}
