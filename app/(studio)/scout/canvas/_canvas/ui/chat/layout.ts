// WHAT COVERS THE MAP'S BOTTOM - the rules the docks, the composer row and the conversation column share (spark
// canvas-agent): a desk (audio, the next night) docks under the map, and everything at the bottom rises over it; the
// minimap's measured box is where the composer row and the column end.

import type { CanvasStore } from "../../store.ts";

/** A desk is docked under the map. */
export const deskOpen = (st: CanvasStore): boolean => st.ui.surface !== null && (st.ui.surface.kind === "audio" || st.ui.surface.kind === "brief");

/** The desk's height and the sheet's width, as desk.module.css and sheet.module.css draw them. */
const DESK_H = "min(60vh, 37.5rem)";
const SHEET_W = "clamp(22.5rem, 30vw, 28.75rem)";

/** The column's bottom: above the minimap, and above the desk when one is docked. */
export const columnBottom = (st: CanvasStore): string => `calc(${st.ui.mini.h}px + var(--sp-loose) * 2${deskOpen(st) ? ` + ${DESK_H}` : ""})`;

/** The composer row's bottom and right: up to the minimap (left of the sheet while it is open), over a desk. */
export const rowBox = (st: CanvasStore): { readonly bottom: string; readonly right: string } => ({
  bottom: deskOpen(st) ? `calc(${DESK_H} + var(--sp-loose))` : "var(--sp-loose)",
  right: `calc(${st.ui.mini.w}px + var(--sp-loose) * 2${st.ui.sheetOpen ? ` + ${SHEET_W}` : ""})`,
});
