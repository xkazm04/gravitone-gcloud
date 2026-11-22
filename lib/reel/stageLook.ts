// HOW A REEL'S STAGE IS SPELLED, AND HOW MANY STAND WHERE - one table for every surface that draws a device reel
// (/reels' three overview views, the reel page, the review, and /scout/canvas's reels river). Before this module the
// canvas mapped a stage to its own item states (data and review both read "made", released read "kept") and /reels
// had its own label table, so the same nineteen folders were spelled and counted two ways.
//
// WHY HERE, IN lib/reel AND NOT packages/domain: FilmStage is lib/reel/film.ts's, and @gt/domain sits below lib, so a
// domain module could not name it without moving the stage machine. This file imports types only (film.ts's
// FilmStage, @gt/ui's chip Tone), holds no fs and no node: import, so a server component and a client island (the
// canvas scene runs in the browser) may both import it.
//
// The hue is a role: amber is the operator's turn (the data stop, a film or a release waiting on a verdict, a bed to
// upload), cyan a machine working (author, render), violet a seat's research, emerald on the Calendar, rose sent
// back. `standing` is what the stage IS for the person: their turn, a machine's, done, out of the walk, the first
// step, or aside (a cut the older CLI pipeline made, which waits on nobody). `yours` is read off it, never typed.
import type { Tone } from "@gt/ui/components/chip/tone.ts";

import type { FilmStage } from "./film.ts";

export type StageStanding = "first" | "yours" | "machine" | "done" | "out" | "aside";

export type StageLook = { readonly label: string; readonly tone: Tone; readonly standing: StageStanding; readonly yours: boolean };

const look = (label: string, tone: Tone, standing: StageStanding): StageLook => ({ label, tone, standing, yours: standing === "yours" });

export const STAGE_LOOK: Readonly<Record<FilmStage, StageLook>> = {
  idea: look("idea", "neutral", "first"),
  data: look("data", "violet", "yours"),
  authoring: look("authoring", "cyan", "machine"),
  rendering: look("rendering", "cyan", "machine"),
  review: look("review", "amber", "yours"),
  redo: look("redo", "rose", "machine"),
  sound: look("sound", "amber", "yours"),
  release: look("release", "amber", "yours"),
  released: look("released", "emerald", "done"),
  dropped: look("dropped", "neutral", "out"),
  // A plan and a short cut from pipeline/reel.mts's older cut path, and no film: nothing here waits on the owner.
  cut: look("older cut", "neutral", "aside"),
};

/** The board's columns and the rail's walk: a redo walks back to authoring, a drop and an older cut leave the walk. */
export const WALK: readonly FilmStage[] = ["idea", "data", "authoring", "rendering", "review", "sound", "release", "released"];

export type ReelTally = {
  readonly total: number;
  /** The operator's turn: a table to keep, a film to judge, a bed to upload, a release to keep. */
  readonly yours: number;
  readonly released: number;
  /** Reels whose films the retention sweep has deleted bytes of. */
  readonly archived: number;
  readonly cut: number;
  readonly dropped: number;
};

/** One count for every surface: /reels' head and the canvas's reels river head read the same numbers. */
export function tallyReels(rows: readonly { readonly stage: FilmStage; readonly archivedBytes?: number }[]): ReelTally {
  let yours = 0;
  let released = 0;
  let archived = 0;
  let cut = 0;
  let dropped = 0;
  for (const r of rows) {
    if (STAGE_LOOK[r.stage].yours) yours++;
    if (r.stage === "released") released++;
    else if (r.stage === "cut") cut++;
    else if (r.stage === "dropped") dropped++;
    if (r.archivedBytes !== undefined) archived++;
  }
  return { total: rows.length, yours, released, archived, cut, dropped };
}
