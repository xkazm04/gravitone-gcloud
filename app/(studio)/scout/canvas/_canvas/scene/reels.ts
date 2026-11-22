// THE DEVICE'S DATA REELS ON THE MAP - pure. A reel folder (/reels' row) is a lot in the Data reels basin, on one river
// for this device's reels, in the stage column its film stage reached. Its label, hue and count are /reels' own
// (lib/reel/stageLook.ts): the canvas never spells a reel's stage in its item-state words.
//
// Placement still needs an ItemState (the lanes sort, colour a road's segments and count live water by it), so it is
// derived ONCE here, from the shared table's `standing`: the operator's turn is `made` (it waits), a machine at work
// is `in-production`, released is `kept`, dropped is `thrown`, and the first step and an older cut are
// `outline-kept` (live, waiting on nobody).
//
// `x` is the reel family's station longitude the stage reached (pipelines.ts FAMILIES.reel), what the achieved blocks
// colour (../lanes/achieved.ts).

import type { FilmStage } from "@/lib/reel/film";
import { FILM_STAGES } from "@/lib/reel/film";
import { STAGE_LOOK, tallyReels, type ReelTally, type StageStanding } from "@/lib/reel/stageLook";

import type { CanvasReel } from "../../_port/contract.ts";
import type { ItemState, Tone } from "../tables.ts";
import type { Item, River } from "./types.ts";

export type ReelPlace = { readonly si: number; readonly state: ItemState; readonly x: number };

/** Stage column (0 seed ... 5 output) and the reel station the stage reached. */
const AT: Readonly<Record<FilmStage, { readonly si: number; readonly x: number }>> = {
  idea: { si: 2, x: 2 },
  data: { si: 2, x: 2.5 },
  authoring: { si: 3, x: 2.5 },
  rendering: { si: 4, x: 4 },
  review: { si: 4, x: 5 },
  redo: { si: 4, x: 4 },
  sound: { si: 5, x: 5 },
  release: { si: 5, x: 5.75 },
  released: { si: 5, x: 6.5 },
  dropped: { si: 4, x: 2.5 },
  // The older pipeline's short cut stands at the full-cut station; it went no further (no deliver, no publish).
  cut: { si: 5, x: 5 },
};

const STANDING_STATE: Readonly<Record<StageStanding, ItemState>> = { first: "outline-kept", yours: "made", machine: "in-production", done: "kept", out: "thrown", aside: "outline-kept" };

export const REEL_PLACE: Readonly<Record<FilmStage, ReelPlace>> = Object.fromEntries(
  FILM_STAGES.map((s) => [s, { ...AT[s], state: STANDING_STATE[STAGE_LOOK[s].standing] }]),
) as Record<FilmStage, ReelPlace>;

/** @gt/ui's chip hue as the canvas's token name: the neutral rest is the muted ink. */
const CANVAS_TONE = { neutral: "muted", cyan: "cyan", violet: "violet", emerald: "emerald", amber: "amber", rose: "rose" } as const satisfies Record<(typeof STAGE_LOOK)[FilmStage]["tone"], Tone>;

/** A stage's hue as a canvas token. */
export const reelTone = (stage: FilmStage): Tone => CANVAS_TONE[STAGE_LOOK[stage].tone];

/** A reel item's word and hue, /reels' own; null for anything else on the map. */
export function reelLook(it: Pick<Item, "reel">): { readonly word: string; readonly tone: Tone } | null {
  if (it.reel === undefined) return null;
  return { word: STAGE_LOOK[it.reel.stage].label, tone: reelTone(it.reel.stage) };
}

/** The reels river's tally, the same count /reels' head shows. */
export const reelTally = (r: Pick<River, "items">): ReelTally => tallyReels(r.items.flatMap((it) => (it.reel === undefined ? [] : [it.reel])));

/** The river head's word: what waits on the operator, else how many are released. */
export const reelHead = (t: ReelTally): string => (t.yours > 0 ? `${t.yours} yours` : `${t.released}/${t.total} released`);

export const reelItemId = (r: CanvasReel): string => `reel:${r.slug}`;
export const REEL_RIVER = "reel:device";
export const REEL_RIVER_NAME = "reels · this device";
