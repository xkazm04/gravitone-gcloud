"use server";

// A TRACK'S EDIT AND DELETE ON THE AUDIO DESK (spark audio-compose-unify WP3b), as Server Actions through the one
// action core (app/_server/action.ts: who, the input door, the body, the envelope). The facts, the archive and the
// door that judges a patch are lib/sound/trackFacts.ts's; this file binds them. Arrange and Rubric call these
// through @gt/ui's useTrackManage; the scout canvas reaches the same lib through its own port.
//
// A Delete hides several refs when the list's one card is several records (an Arrange version stack): each is
// archived in turn under the store's lock, and a refusal part way names the ref it stopped at - the ones before it
// stay archived, and the Undo the list offers restores every ref it was handed.
import { ok, type Result } from "@gt/domain/errors";
import type { ArchivedTrack, TrackFacts, TrackFactsPatch, TrackRef } from "@gt/domain/track";

import type { ActionResult } from "../../../_server/actionCore.ts";
import { action } from "../../../_server/action.ts";
import { archiveTrack, listArchived, listHouseGenres, readTrackFacts, restoreTrack, saveTrackFacts } from "../../../../lib/sound/trackFacts.ts";
import { archivedIn, saveTrackFactsIn, trackFactsIn, trackRefsIn, type TrackRefsInput } from "./trackInputs.ts";

export type TrackRead = { readonly facts: TrackFacts; readonly houseGenres: readonly string[] };

async function eachRef(refs: readonly TrackRef[], run: (r: TrackRef) => Promise<Result<unknown>>): Promise<Result<{ readonly refs: readonly TrackRef[] }>> {
  for (const r of refs) {
    const got = await run(r);
    if (!got.ok) return got;
  }
  return ok({ refs });
}

const factsAction = action("audio track facts", trackFactsIn, async (i) => {
  const [facts, genres] = await Promise.all([readTrackFacts(i.ref), listHouseGenres()]);
  if (!facts.ok) return facts;
  return ok({ facts: facts.value, houseGenres: genres.ok ? genres.value : [] });
});

const saveAction = action("audio track save", saveTrackFactsIn, async (i) => {
  const r = await saveTrackFacts(i.ref, i.patch as TrackFactsPatch);
  return r.ok ? ok({ facts: r.value }) : r;
});

const archiveAction = action("audio track archive", trackRefsIn, (i) => eachRef(i.refs, (r) => archiveTrack(r)));
const restoreAction = action("audio track restore", trackRefsIn, (i) => eachRef(i.refs, (r) => restoreTrack(r)));
const archivedAction = action("audio track archived", archivedIn, (i) => listArchived(i.kind === undefined ? {} : { kind: i.kind }));

export async function trackFactsAct(input: { readonly ref: TrackRef }): Promise<ActionResult<TrackRead>> {
  return factsAction(input);
}

export async function saveTrackFactsAct(input: { readonly ref: TrackRef; readonly patch: TrackFactsPatch }): Promise<ActionResult<{ readonly facts: TrackFacts }>> {
  return saveAction(input);
}

export async function archiveTrackAct(input: TrackRefsInput): Promise<ActionResult<{ readonly refs: readonly TrackRef[] }>> {
  return archiveAction(input);
}

export async function restoreTrackAct(input: TrackRefsInput): Promise<ActionResult<{ readonly refs: readonly TrackRef[] }>> {
  return restoreAction(input);
}

export async function archivedAct(input: { readonly kind?: "music" | "sfx" }): Promise<ActionResult<readonly ArchivedTrack[]>> {
  return archivedAction(input);
}
