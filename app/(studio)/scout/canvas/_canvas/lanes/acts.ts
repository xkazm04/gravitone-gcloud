// THE LANES' MOVES - one canvas, three zooms (prototype scout-canvas-nesting, round 2). A basin's title flies to basin
// zoom with the basin's lanes from the top of the view; a lane flies to town zoom with its pipelines' rows filling the
// view; a pipeline flies to street zoom on its row and docks its timeline under the map (a production's timeline is
// its own street). Columns always fit the view's width (../render/lanes.ts), so only the camera's y and zoom move.

import { gameHref } from "../../../../games/_list/facts.ts";
import { openStreet } from "../production/acts.ts";
import { flyTo, vh } from "../render/camera.ts";
import { ROW_H, rowY } from "../scene/lanes.ts";
import type { Basin, Item, River } from "../scene/types.ts";
import type { CanvasStore } from "../store.ts";
import { LEVELS } from "../tables.ts";

const TOP = 56;
const clampZ = (z: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, z));
const midX = (st: CanvasStore): number => (st.scene.world.x0 + st.scene.world.x1) / 2;

/** Fly so the world y `top` sits under the view's top edge at zoom z. */
const flyTop = (st: CanvasStore, top: number, z: number, dur = 600): void => flyTo(st, midX(st), top + (vh(st) / 2 - TOP) / z, z, dur);

export function flyBasin(st: CanvasStore, b: Basin): void {
  const z = clampZ((vh(st) - TOP * 2) / Math.max(1, b.y1 - b.y0), LEVELS[1].from * 1.25, LEVELS[2].from * 0.86);
  flyTop(st, b.y0 + 70, z);
}

export function flyLane(st: CanvasStore, r: River): void {
  const z = clampZ((vh(st) - TOP * 2) / Math.max(1, r.h), LEVELS[2].from * 1.08, LEVELS[3].from * 0.92);
  flyTop(st, r.y0, z);
}

/** A pipeline's row at street zoom, its timeline docked under the map (the dock frames the row once it has its
 *  height: ./TimelineDock.tsx frameRow). */
export function openPipe(st: CanvasStore, it: Item): void {
  st.ui.sel = { type: "item", ref: it };
  st.openSurface({ kind: "timeline", item: it.id });
}

/** The row near the top of what the dock leaves of the map, at street zoom. */
export function frameRow(st: CanvasStore, it: Item): void {
  flyTop(st, rowY(it.river, it.lane) - ROW_H * 1.5, Math.max(st.ui.cam.z, LEVELS[3].z));
}

/** A production's row opens its street (the Timeline it already has). */
export const openProd = (st: CanvasStore, production: string): void => openStreet(st, production);

/** A game's row leaves the canvas for the game's room (spark games S2 WP7). */
export const openGame = (st: CanvasStore, slug: string): void => st.go(gameHref(slug));

export const timelineOf = (st: CanvasStore): Item | null => {
  const s = st.ui.surface;
  return s?.kind === "timeline" ? (st.scene.itemBy.get(s.item) ?? null) : null;
};
