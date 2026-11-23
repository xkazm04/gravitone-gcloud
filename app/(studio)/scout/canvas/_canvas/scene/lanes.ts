// A LANE'S ROWS - pure. Below the continent every river is a lane: a header row (its road of achieved blocks) and one
// row per pipeline under it, waiting work first, then by state, newest first. A river is as tall as its rows, so the
// camera's zoom only has to grow the rows: at basin zoom a lane reads as its header, at town zoom its rows open, at
// street zoom one row fills the band above the timeline.

import { STATE } from "../tables.ts";
import type { Item, River } from "./types.ts";

/** World units: the lane's header row, one pipeline's row, the gap under the last row. */
export const LANE_HEAD = 46;
export const ROW_H = 18;
export const LANE_FOOT = 10;

export const laneOrder = (a: Item, b: Item): number =>
  Number(STATE[b.state].waits) - Number(STATE[a.state].waits) || STATE[a.state].ord - STATE[b.state].ord || b.at.localeCompare(a.at);

/** Rows a river holds: a production is one row (its timeline street), a game one row (its room); otherwise one per
 *  item. */
export const rowsOf = (r: River): number => (r.prod !== null || r.game !== null ? 1 : r.items.length);

export const laneHeight = (r: River): number => LANE_HEAD + Math.max(1, rowsOf(r)) * ROW_H + LANE_FOOT;

/** Numbers each item's row in its river, in lane order. */
export function numberRows(r: River): void {
  [...r.items].sort(laneOrder).forEach((it, i) => {
    it.lane = i;
  });
}

/** The world y of a row's middle. */
export const rowY = (r: River, i: number): number => r.y0 + LANE_HEAD + i * ROW_H + ROW_H / 2;
