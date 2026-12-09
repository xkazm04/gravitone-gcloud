"use server";

// THE OWNER'S ACTS ON A GAME'S SOUND (spark game-engine WP-C): a kept take joins the game as a track, a track nothing plays
// leaves it. Server Actions through the one action core, beside ./acts.ts and like them one lib/games call each
// (lib/games/tracks.ts). Neither spends. Both are the owner's alone: an act-scope token reaching one is refused.
import { err, ok, type Result } from "@gt/domain/errors";

import { addTrack, dropTrack } from "../../../../../lib/games/tracks.ts";
import type { Principal } from "../../../../../lib/principal.ts";
import { action } from "../../../../_server/action.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { actorFor, addTrackInput, dropTrackInput, type ActDone, type AddTrackInput, type DropTrackInput, type TrackDone } from "./inputs.ts";

const ownerOnly = (who: Principal): Result<true> => (actorFor(who).kind === "agent" ? err("refused", "a game's tracks are added and dropped by its owner, never by an agent") : ok(true));
const against = (expectUpdatedAt: string | undefined, act: string) => ({ by: { kind: "owner", act } as const, ...(expectUpdatedAt === undefined ? {} : { expectUpdatedAt }) });

const add = action("games add track", addTrackInput, async ({ slug, expectUpdatedAt, ...track }, who): Promise<Result<TrackDone>> => {
  const owner = ownerOnly(who);
  if (!owner.ok) return owner;
  const r = await addTrack(slug, track, against(expectUpdatedAt, "add track"));
  return r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length, id: r.value.id }) : r;
});
const drop = action("games drop track", dropTrackInput, async (i, who): Promise<Result<ActDone>> => {
  const owner = ownerOnly(who);
  if (!owner.ok) return owner;
  const r = await dropTrack(i.slug, i.trackId, against(i.expectUpdatedAt, "drop track"));
  return r.ok ? ok({ updatedAt: r.value.game.updatedAt, findings: r.value.findings.length }) : r;
});

export async function addTrackAction(input: AddTrackInput): Promise<ActionResult<TrackDone>> {
  return add(input);
}
export async function dropTrackAction(input: DropTrackInput): Promise<ActionResult<ActDone>> {
  return drop(input);
}
