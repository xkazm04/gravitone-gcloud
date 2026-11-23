// THE GAME'S JOBS AS THE ROOM READS THEM (spark games S2 WP6a): which job works on a screen's picture or a line's take,
// newest first, from the live read (../_live/types.ts). Pure.
import type { JobState } from "@gt/domain/job";

import type { RoomJob } from "../_live/types.ts";

export const isOpen = (s: JobState): boolean => s !== "done" && s !== "failed" && s !== "cancelled";

/** The newest job drawing this screen's variants, while it is open or after it failed (a done one has landed). */
export function artJobOf(jobs: readonly RoomJob[], screenId: string): RoomJob | undefined {
  const j = jobs.find((x) => x.producer === "game-art" && x.screens.includes(screenId));
  return j !== undefined && j.state !== "done" ? j : undefined;
}

/** The newest job voicing this line, while it is open or after it failed. */
export function lineJobOf(jobs: readonly RoomJob[], screenId: string, lineId: string): RoomJob | undefined {
  const key = `${screenId}/${lineId}`;
  const j = jobs.find((x) => x.producer === "game-lines" && x.lines.includes(key));
  return j !== undefined && j.state !== "done" ? j : undefined;
}

/** The jobs a receipt launched, as the live read holds them now. */
export const launchedJobs = (jobs: readonly RoomJob[], ids: readonly string[]): readonly RoomJob[] => jobs.filter((j) => ids.includes(j.jobId));
