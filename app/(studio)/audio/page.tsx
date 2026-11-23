// /audio - the Audio lane's desk (owner rulings 2026-10-17: v1's Recipe Book rebuilt as the
// composer, Phase 5 L52; every Sound lab tool folded in, Phase 6). One page, its sections a table
// (./_audio/desk.ts) and its kind - music or sfx - in the URL beside the section; each section
// reads on the server and hands one client island its data and its Server Actions.
//
//   overview  where the desk opens (design baseline P4, 2026-11-17): the rooms as cards in the studio's place,
//             the studio's dock kept, a message sent from it opening the conversation in compose (./_overview);
//   compose   the audio studio (spark audio-agent-studio, stage S2): a person says what they want
//             in the dock, an outside agent answers with a track, its parts and its next steps
//             (./studio/); `?s=studio` is an alias. It retired the seed composer, the say-it /
//             by-ear / from-a-track doors and the local-band form: the engines and Server Actions
//             they reached stay, because the agent's MCP ops call them;
//   arrange   kept takes as version stacks, stages across and groups down: moves, finalize with
//             a library label, the Suno round trip, the rows (./_audio/Arrange.tsx);
//   cover,    compose's two non-verbal starts (spark audio-compose-unify S2), drawn in the conversation's place
//   hunt      under `?s=compose&start=cover|hunt` with the dock kept: a song covered by YuE2 (./_cover), or an
//             idea drafted into a map of axes and leaves, leaves priced in audio-seconds, auditioned side by
//             side, a crown that is a keep, the lesson signed (./_hunt). Their winner continues as a take in a
//             new conversation; the old `?s=cover|hunt` redirects to the start;
//   lessons   "when X, brief Y, because Z", saved only on the operator's confirm (./_lessons);
//   strengths provider x facet, per provider, nothing printed under three takes (./_insight);
//   rubric    1-10 per dimension on a judged take, the ledger's own mean; music draws its takes and Suno
//             clips as song trees (./_insight/trees), sfx the pile;
//   batch     N identical briefs priced through a receipt, to measure a provider's spread;
//   song lab  the YuE2 knockout (spark yue2-song-lab S2): the agent seeds a bracket of lyric-gate
//             passers and books every match, the owner judges blind matches and keeps or removes
//             the agent's proposals (./_songlab); music only, so the kind rail is not drawn;
//   release   kept takes gathered into a single, EP or album with a distributor's metadata, rights,
//             sleeve, one-click master and channels (spark audio-distribution S1, ./_release).
// What the desk does not do is judge: keep and reject belong to the Board's audio triage.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";


import { audibleIds } from "../../../lib/audio/atlas.ts";
import { warmWorkers } from "../../../lib/audio/renderWorker.ts";
import { editRows, moveCard } from "./_audio/arrangeActs.ts";
import { deskEngines, finalizedCount, readArrange } from "./_audio/arrangeRead.ts";
import { legacyStartHref, parseDeskUrl, type Section as DeskSection } from "./_audio/desk.ts";
import { archivedAct, archiveTrackAct, restoreTrackAct, saveTrackFactsAct, trackFactsAct } from "./_audio/trackActs.ts";
import { LazyArrange, LazyBatch, LazyHunt, LazyRelease, LazyRubric, LazySongTrees, LazyStrengths } from "./_audio/Lazy.tsx";
import { audioNow } from "./_audio/read.ts";
import { crownTake, draftHuntLesson, draftHuntMap, renderLeaves } from "./_hunt/acts.ts";
import { readHunt } from "./_hunt/read.ts";
import { huntParam } from "./_hunt/url.ts";
import { confirmLessonAct } from "./_lessons/acts.ts";
import { Lessons } from "./_lessons/Lessons.tsx";
import { readLessons } from "./_lessons/read.ts";
import { CoverDesk } from "./_cover/LazyCover.tsx";
import { briefCoverAct, continueCoverAct, launchCoverAct, pickCoverAct, saveCoverStylesAct } from "./_cover/acts.ts";
import { readCoverDesk } from "./_cover/read.ts";
import { fileSunoCoverAct, sendSunoCoverAct } from "./_cover/sunoActs.ts";
import { batchConfirm, batchReceipt, matchSongTrack, newSongTreeAct, scoreSongTrack, scoreTake, unmatchSongTrack } from "./_insight/acts.ts";
import { readBatch, readRubricPile, readSongTreeView, readStrengths, unscoredCount } from "./_insight/read.ts";
import { readRelease } from "./_release/read.ts";
import { parseReleaseUrl } from "./_release/url.ts";
import { openMatches } from "./_songlab/read.ts";
import { SongLabSection } from "./_songlab/Section.tsx";
import { parseSongLabUrl } from "./_songlab/url.ts";
import { Overview } from "./_overview/Overview.tsx";
import { readRoomStates } from "./_overview/read.ts";
import { StudioSection } from "./studio/Studio.tsx";
import { parseStudioUrl } from "./studio/url.ts";
import s from "./_audio/audio.module.css";
import { ContextColumn } from "../_shell/ContextColumn.tsx";
import { audioRooms, type NavTally } from "../_shell/navModel.ts";

export const metadata: Metadata = { title: "Gravitone · Audio" };

// A track's Edit and Delete (spark audio-compose-unify WP3b): the same acts on the Arrange board and the Rubric.
const TRACK_ACTS = { trackFacts: trackFactsAct, saveTrackFacts: saveTrackFactsAct, archiveTrack: archiveTrackAct, restoreTrack: restoreTrackAct, archived: archivedAct };
// The music rubric's song trees (spark rubric-song-trees): match, new tree, send back, score a track.
const TREE_ACTS = { match: matchSongTrack, newTree: newSongTreeAct, unmatch: unmatchSongTrack, score: scoreSongTrack };
const COVER_ACTS = { launch: launchCoverAct, brief: briefCoverAct, pick: pickCoverAct, saveStyles: saveCoverStylesAct, sendSuno: sendSunoCoverAct, fileSuno: fileSunoCoverAct, continueInCompose: continueCoverAct };
const HUNT_ACTS = { draftHuntMap, renderLeaves, crownTake, draftHuntLesson, confirmLessonAct };

type Search = Promise<Readonly<Record<string, string | string[] | undefined>>>;

export default async function AudioPage({ searchParams }: { readonly searchParams: Search }) {
  const q = await searchParams;
  // Spark audio-compose-unify S2: Cover and Hunt open inside Compose. An old `?s=cover` / `?s=hunt` is redirected to
  // the start, its params kept, rather than drawn at both addresses: one address means one current room in the column,
  // one place a reload, the back button and the desks' own links agree on.
  const legacy = legacyStartHref(q);
  if (legacy !== undefined) redirect(legacy);
  const url = parseDeskUrl(q);
  const registry = deskEngines();
  const lab = parseSongLabUrl(q);
  const [final, unscored, open] = await Promise.all([finalizedCount(url.kind), unscoredCount(url.kind), openMatches(lab)]);
  // What the address cannot say: the rooms' tallies, read here (../_shell/navModel.ts builds the rest).
  const tallies: Partial<Record<DeskSection, NavTally>> = {
    ...(final.ok ? { arrange: { value: final.value, label: "final" } } : {}),
    ...(unscored.ok ? { rubric: { value: unscored.value, label: "unscored" } } : {}),
    ...(open !== undefined ? { songlab: { value: open, label: "open" } } : {}),
  };
  const rooms = audioRooms(q, tallies);
  let body: ReactNode;
  if (url.section === "overview") {
    const studio = parseStudioUrl(q);
    // What is in each room now, every read on its own (./_overview/read.ts): a failed one leaves its card without a foot.
    // Started here and awaited inside Overview, so the reads run while the studio section reads its conversations.
    const states = readRoomStates({ kind: url.kind, source: studio.source, nowMs: audioNow() });
    body = <StudioSection url={{ ...studio, stage: "make" }} cover={<Overview rooms={rooms} states={states} />} />;
  }
  else if (url.section === "arrange") body = <LazyArrange view={await readArrange(url.kind)} acts={{ moveCard, editRows, track: TRACK_ACTS }} />;
  else if (url.section === "lessons") body = <Lessons view={await readLessons(url.kind)} />;
  else if (url.section === "strengths") body = <LazyStrengths key={url.kind} view={await readStrengths(url.kind)} lessonDoor={confirmLessonAct} />;
  else if (url.section === "rubric" && url.kind === "music") body = <LazySongTrees read={await readSongTreeView()} acts={{ trees: TREE_ACTS, track: TRACK_ACTS }} />;
  else if (url.section === "rubric") body = <LazyRubric key={url.kind} view={await readRubricPile(url.kind)} acts={{ scoreTake, track: TRACK_ACTS }} />;
  else if (url.section === "songlab") body = <SongLabSection url={lab} />;
  else if (url.section === "release") {
    const rel = parseReleaseUrl(q);
    body = <LazyRelease read={await readRelease(rel)} url={rel} />;
  }
  else if (url.section === "batch") body = <LazyBatch key={url.kind} view={readBatch(url.kind, registry)} nowMs={audioNow()} acts={{ batchReceipt, batchConfirm }} />;
  else {
    // The studio: one way in to composing. Its candidates are auditioned on this machine's samples,
    // so the render workers warm up first (the first play mark pressed answers like the tenth).
    if ((await audibleIds()).length > 0) warmWorkers();
    const studio = parseStudioUrl(q);
    const { start, ...here } = studio;
    // S2: a start drawn in make's place, the conversation's dock kept - as the overview is. The host is handed the
    // address without the start, so a message sent from the dock opens the conversation (its afterSend).
    if (start !== undefined && (studio.stage === undefined || studio.stage === "make")) {
      const desk = start === "cover" ? <CoverDesk view={await readCoverDesk(q)} acts={COVER_ACTS} hostPolls={studio.source === "live"} /> : <LazyHunt view={await readHunt(url.kind, huntParam(q))} acts={HUNT_ACTS} nowMs={audioNow()} />;
      body = <StudioSection url={{ ...here, stage: "make" }} cover={desk} />;
    } else body = <StudioSection url={studio} />;
  }
  return (
    <div className={s.desk}>
      <ContextColumn rooms={rooms} />
      <div className={s.work}>{body}</div>
    </div>
  );
}
