// THE DRILL'S MOVES - one level in, one level out. A lane focuses its pipelines; a pipeline opens its timeline, and
// a production's timeline is its street (../production/Street.tsx, the Timeline the pulled commit made). Out goes
// one level at a time; out of a basin closes the drill onto the continent.

import type { FamilyKey } from "../pipelines.ts";
import type { CanvasStore, DrillLook } from "../store.ts";
import { openStreet } from "../production/acts.ts";

type Drill = Extract<NonNullable<CanvasStore["ui"]["surface"]>, { kind: "drill" }>;

export const drillOf = (st: CanvasStore): Drill | null => (st.ui.surface?.kind === "drill" ? st.ui.surface : null);

export function openDrill(st: CanvasStore, basin: FamilyKey, lane: string | null = null, item: string | null = null): void {
  st.openSurface({ kind: "drill", basin, lane, item });
}

export function focusLane(st: CanvasStore, lane: string | null): void {
  const d = drillOf(st);
  if (d !== null) openDrill(st, d.basin, lane, null);
}

export function openPipe(st: CanvasStore, item: string | null, production: string | null = null): void {
  const d = drillOf(st);
  if (d === null) return;
  if (production !== null) return openStreet(st, production);
  openDrill(st, d.basin, d.lane, item);
}

/** One level out; false when the drill is not open. */
export function drillBack(st: CanvasStore): boolean {
  const d = drillOf(st);
  if (d === null) return false;
  if (d.item !== null) openDrill(st, d.basin, d.lane, null);
  else if (d.lane !== null) openDrill(st, d.basin, null, null);
  else st.closeSurface();
  return true;
}

export const setLook = (st: CanvasStore, look: DrillLook): void => st.set("drillLook", look);
