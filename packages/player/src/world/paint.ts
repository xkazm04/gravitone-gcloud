import type { Location } from "@gt/domain/game";
import { LIVE_SCREEN_RE } from "@gt/domain/gameWorld";

import type { PaintSeam } from "./seam.ts";

// LATE PAINT IN THE PLAYER (spark dating-sim WP-D), pure: a live scene shows its place's plate and her portrait at once,
// asks for its picture on arrival, and while the picture is being drawn asks again every five seconds, for three minutes
// at most (a draw on the seat measured 46-66 s). What landed is the picture the stage and the date scene show.

export const PAINT_EVERY_MS = 5_000;
export const PAINT_FOR_MS = 180_000;

/** A live scene's picture as it stands: the blob once it landed, `pending` while it is drawn. */
export type Painted = { readonly screenId: string; readonly sha?: string; readonly pending: boolean };

export type PaintAnswer = Awaited<ReturnType<PaintSeam>>;

/** What one answer means: the picture, ask again, or stop (no picture this time; the plate stays). */
export function paintStep(answer: PaintAnswer, since: number, now: number): { readonly sha: string } | "again" | "stop" {
  if (answer === null) return "stop";
  if ("blobSha" in answer) return { sha: answer.blobSha };
  return now - since + PAINT_EVERY_MS <= PAINT_FOR_MS ? "again" : "stop";
}

/** Whether a screen gets a late picture: a live scene of a run. */
export const paints = (screenId: string | undefined, runId: string | undefined): boolean => screenId !== undefined && runId !== undefined && LIVE_SCREEN_RE.test(screenId);

/** The picture a live scene stands in until its own lands, or after it: the painted one, else its place's plate. */
export function stillOf(screen: { readonly id: string; readonly locationId: string }, locations: readonly Pick<Location, "id" | "plateSha">[], painted: Painted | undefined): string | undefined {
  if (!LIVE_SCREEN_RE.test(screen.id)) return undefined;
  return (painted?.screenId === screen.id ? painted.sha : undefined) ?? locations.find((l) => l.id === screen.locationId)?.plateSha;
}
