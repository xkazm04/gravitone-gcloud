import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import { gameStageOf, type Game } from "@gt/domain/game";
import { hasSpot, LINE_STAGING_FIELDS, PLACE_FIELDS, STAGING_FIELDS, withStaged, type StagingSpot } from "@gt/domain/gameOwned";
import { ENTERS, LINE_BEATS, MOODS, MOTIONS, POSES, WEATHERS } from "@gt/domain/gameStaging";

import { mutateGame } from "../../../../lib/games/store.ts";
import { defineOp, WRITES, type McpToolSpec } from "../op.ts";
import { gameView, GAMES_OPS_FAMILY, screenIdArg, slugArg } from "./gamesShape.ts";

// `gt_games stage` (spark game-engine WP-E): staging alone, field by field. `write` replaces a whole screen, so restaging an act
// with it means sending every line, choice, condition and route again, and one left out is gone from the story. Here a
// field named is set, null clears it, and everything else stands.
//
// The owner's fields stay the owner's (lib/games/store.ts commit): one this call would have moved is put back and named in
// `keptForOwner`. Unknown tracks and undrawn poses come back as findings, as they do from `write`.

const track = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const or = <T extends z.ZodType>(t: T) => t.nullable().optional();
const lineIn = z.strictObject({ id: track, pose: or(z.enum(POSES)), beat: or(z.enum(LINE_BEATS)), sfx: or(track) });
const screenIn = z.strictObject({ id: screenIdArg, enter: or(z.enum(ENTERS)), motion: or(z.enum(MOTIONS)), mood: or(z.enum(MOODS)), weather: or(z.enum(WEATHERS)), music: or(track), sfx: or(track), lines: z.array(lineIn).max(12).optional() });
const placeIn = z.strictObject({ id: track, music: or(track), weather: or(z.enum(WEATHERS)) });

type Move = { readonly spot: StagingSpot; readonly value: string | null };

/** The fields a row names, each as one move. */
function moves(screens: readonly z.output<typeof screenIn>[], locations: readonly z.output<typeof placeIn>[]): readonly Move[] {
  const out: Move[] = [];
  const add = (spot: StagingSpot, value: string | null | undefined): void => void (value !== undefined && out.push({ spot, value }));
  for (const s of screens) {
    for (const field of STAGING_FIELDS) add({ on: "screen", id: s.id, field }, s[field]);
    for (const l of s.lines ?? []) for (const field of LINE_STAGING_FIELDS) add({ on: "line", screenId: s.id, id: l.id, field }, l[field]);
  }
  for (const l of locations) for (const field of PLACE_FIELDS) add({ on: "location", id: l.id, field }, l[field]);
  return out;
}

const missing = (p: StagingSpot): string => (p.on === "line" ? `line ${p.screenId}/${p.id}` : `${p.on} ${p.id}`);

export const GAMES_STAGE_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "stage",
    title: "Stage screens",
    description: "Set staging alone: screens {id, enter?, motion?, mood?, weather?, music?, sfx?, lines?: [{id, pose?, beat?, sfx?}]}, locations {id, music?, weather?}. null clears, the rest stands. keptForOwner = the owner's, left as it was.",
    input: z.object({ slug: slugArg, screens: z.array(screenIn).max(200).optional(), locations: z.array(placeIn).max(64).optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, screens, locations }) => {
      const all = moves(screens ?? [], locations ?? []);
      if (all.length === 0) return err("invalid", "games stage: name at least one staging field on a screen, a line or a location");
      const w = await mutateGame(slug, (g): Result<Game> => {
        const lost = all.find((m) => !hasSpot(g, m.spot));
        if (lost !== undefined) return err("not-found", `${slug} has no ${missing(lost.spot)}`);
        return ok(all.reduce((at, m) => withStaged(at, m.spot, m.value ?? undefined), g));
      }, { by: { kind: "agent", act: "stage" } });
      if (!w.ok) return w;
      const { game, findings, back } = w.value;
      return ok({ slug, stage: gameStageOf(game), moved: all.length - (back?.length ?? 0), findings, ...(back === undefined ? {} : { keptForOwner: back }), view: gameView(slug) });
    },
  }),
];
