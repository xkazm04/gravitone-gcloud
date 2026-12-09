// THE LIVE WORLD'S SEAMS FOR THE ROOM'S PLAYER (spark dating-sim WP-D): the player's world and paint seams
// (@gt/player/world/seam) over the room's Server Actions, and a live run read back for a save that stands on one. Any
// refusal is null - no scene this time, no picture this time - and the player takes its written way on.
import type { Walk } from "@gt/domain/gamePlay";
import type { LiveRun } from "@gt/domain/gameWorld";
import type { PlayerRun } from "@gt/player/player";
import type { PaintSeam, WorldSeam } from "@gt/player/world/seam";

import type { PaintAnswer } from "../../../../../lib/games/paint.ts";
import type { NextScene } from "../../../../../lib/games/world.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { PaintInput } from "../_actions/paint.ts";
import type { NextInput } from "../_actions/world.ts";

type Act<I, T> = (input: I) => Promise<ActionResult<T>>;

/** The room's acts a live world plays through; each absent = that part plays without it. */
export type WorldActs = {
  readonly world?: Act<NextInput, NextScene | null> | undefined;
  readonly paint?: Act<PaintInput, PaintAnswer> | undefined;
  readonly runs?: Act<{ readonly slug: string }, readonly LiveRun[]> | undefined;
};

/** The walk as the world action's door reads it: a step's moves are the engine's adds, the only writes a talk makes. */
const wireWalk = (walk: Walk): NextInput["walk"] =>
  walk.map((st) => {
    const via = st.via;
    if (via === undefined || !("choice" in via)) return { screen: st.screen, flags: { ...st.flags }, ...(via === undefined ? {} : { via: { route: via.route } }) };
    const moves = via.moves?.flatMap((m) => (m.op === "add" && typeof m.value === "number" ? [{ flag: m.flag, op: "add" as const, value: m.value }] : []));
    return { screen: st.screen, flags: { ...st.flags }, via: { choice: via.choice, label: via.label, ...(via.roll === undefined ? {} : { roll: { ...via.roll } }), ...(moves === undefined ? {} : { moves }) } };
  });

const settled = async <T>(r: Promise<ActionResult<T>>): Promise<T | null> => {
  const got = await r.catch(() => /* drop: a failed turn is no answer; the written way on is taken */ null);
  return got !== null && got.ok ? got.value : null;
};

export function worldSeams(slug: string, acts: WorldActs): { readonly world?: WorldSeam; readonly paint?: PaintSeam; readonly runs?: (runId: string) => Promise<PlayerRun | undefined> } {
  const { world, paint, runs } = acts;
  return {
    ...(world === undefined ? {} : { world: (i) => settled(world({ slug, ...(i.runId === undefined ? {} : { runId: i.runId }), walk: wireWalk(i.walk) })) }),
    ...(paint === undefined ? {} : { paint: (i) => settled(paint({ slug, runId: i.runId, screenId: i.screenId })) }),
    ...(runs === undefined ? {} : { runs: async (runId) => (await settled(runs({ slug })))?.find((r) => r.id === runId) }),
  };
}
