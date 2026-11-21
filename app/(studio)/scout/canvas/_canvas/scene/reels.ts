// THE DEVICE'S DATA REELS ON THE MAP - pure. A reel folder (/reels' row) is a lot in the Data reels basin, on one river
// for this device's reels, in the stage column its film stage reached. Its state is read off that stage, never guessed:
// a stage that waits on the operator (the data stop, the film's review, the bed, the release) is `made`; a render or an
// authoring session under way is `in-production` or `pending`; a released film is `kept`; a dropped one is `thrown`.
//
// `x` is the reel family's station longitude the stage reached (pipelines.ts FAMILIES.reel), what the achieved blocks
// colour (../drill/achieved.ts).

import type { FilmStage } from "@/lib/reel/film";

import type { CanvasReel } from "../../_port/contract.ts";
import type { ItemState } from "../tables.ts";

export type ReelPlace = { readonly si: number; readonly state: ItemState; readonly x: number };

/** Stage column (0 seed ... 5 output), state, and the reel station the stage reached. */
export const REEL_PLACE: Readonly<Record<FilmStage, ReelPlace>> = {
  idea: { si: 2, state: "outline-kept", x: 2 },
  data: { si: 2, state: "made", x: 2.5 },
  authoring: { si: 3, state: "in-production", x: 2.5 },
  rendering: { si: 4, state: "pending", x: 4 },
  review: { si: 4, state: "made", x: 5 },
  redo: { si: 4, state: "in-production", x: 4 },
  sound: { si: 5, state: "made", x: 5 },
  release: { si: 5, state: "made", x: 5.75 },
  released: { si: 5, state: "kept", x: 6.5 },
  dropped: { si: 4, state: "thrown", x: 2.5 },
};

export const reelItemId = (r: CanvasReel): string => `reel:${r.slug}`;
export const REEL_RIVER = "reel:device";
export const REEL_RIVER_NAME = "reels · this device";
