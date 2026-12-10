// /games/<slug> - THE PRODUCTION ROOM (spark games S2 WP5; contest games-story-tree-r2 entry C/1, the owner's pick).
// One decision-story game as a production: the agent bar, the ribbon of the whole game, the act stage and its
// inspector, the production page per screen (./_room).
//
// A Server Component: the room is read here through ../_port (the fixture universe, or the games store with the
// pictures this device holds) and handed whole to the room's client island; a game that does not exist is a 404,
// and one whose game.json does not read draws the store's own sentence. Beside it (WP6a): the live read (./_live:
// the relay, presence, the game's jobs and casting rounds) and the owner's acts as Server Action props (./_actions).
// `?play=<screen>` (S3 P0) opens the player over the room on that screen, `?play` alone on the start; it is where
// ./play (/games/<slug>/play?from=<screen>) redirects.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { serverGames } from "../_port/port.ts";
import type { RoomView } from "../_port/types.ts";
import { dropBranchAction, dropHudAction, editLineAction, keepBranchAction, pickArtAction, pickHudAction, pickShellAction, pickVariantAction, readShellAction, saveTweakAction, sayAction, setActiveTakeAction } from "./_actions/acts.ts";
import { askArtAction, askArtSampleAction, askLineAction, askOrnamentsAction, askUncoveredAction, confirmAskAction, pickVoiceAction } from "./_actions/asks.ts";
import { keepWalkAtAction, pinAction } from "./_actions/pin.ts";
import { dropPromiseAction, keepPromiseAction } from "./_actions/promises.ts";
import { settleReadingAction } from "./_actions/readings.ts";
import { handBackPenAction, keepWayAction, wayAsIfAction } from "./_actions/ways.ts";
import { auditionAction, keepAuditionedAction, revisionCutAction } from "./_actions/audition.ts";
import { revertRevisionAction, revisionDiffAction, revisionsAction } from "./_actions/revisions.ts";
import { castingAction, markVoiceAction, pickSlateAction, recordSlateAction } from "./_actions/cast.ts";
import { heartFlagsAction, roleHeartAction, worldAction } from "./_actions/heart.ts";
import { liveAction } from "./_actions/live.ts";
import { paintAction } from "./_actions/paint.ts";
import { setMechanicsAction } from "./_actions/rules.ts";
import { keepRunAction, runsAction, trialsAction } from "./_actions/runs.ts";
import { checkGameAction, dropWalkAction, handBackAction, keepWalkAction, keptTakesAction, stageAction } from "./_actions/staging.ts";
import { addTrackAction, dropTrackAction } from "./_actions/tracks.ts";
import { nextSceneAction } from "./_actions/world.ts";
import { roomKeys } from "./_live/key.ts";
import { roomLive } from "./_live/read.ts";
import type { RoomActs } from "./_room/acts.ts";
import { Room } from "./_room/Room.tsx";
import r from "./_room/room.module.css";

export const metadata: Metadata = { title: "Gravitone · Game" };

const ACTS: RoomActs = {
  setMechanics: setMechanicsAction,
  live: liveAction,
  play: { world: nextSceneAction, paint: paintAction },
  heart: { roleHeart: roleHeartAction, world: worldAction, heartFlags: heartFlagsAction, runs: runsAction, keepRun: keepRunAction, trials: trialsAction },
  pin: { pin: pinAction, keepAt: keepWalkAtAction },
  settleReading: settleReadingAction,
  keepPromise: keepPromiseAction,
  dropPromise: dropPromiseAction,
  revisions: revisionsAction,
  revisionDiff: revisionDiffAction,
  revertRevision: revertRevisionAction,
  audition: auditionAction,
  keepAuditioned: keepAuditionedAction,
  revisionCut: revisionCutAction,
  ways: { keep: keepWayAction, asIf: wayAsIfAction, handBack: handBackPenAction },
  editLine: editLineAction,
  setActiveTake: setActiveTakeAction,
  pickVariant: pickVariantAction,
  keepBranch: keepBranchAction,
  dropBranch: dropBranchAction,
  say: sayAction,
  pickHud: pickHudAction,
  pickArt: pickArtAction,
  pickShell: pickShellAction,
  readShell: readShellAction,
  saveTweak: saveTweakAction,
  dropHud: dropHudAction,
  askArt: askArtAction,
  askArtSample: askArtSampleAction,
  askOrnaments: askOrnamentsAction,
  askLine: askLineAction,
  askUncovered: askUncoveredAction,
  confirm: confirmAskAction,
  casting: castingAction,
  recordSlate: recordSlateAction,
  markVoice: markVoiceAction,
  pickSlate: pickSlateAction,
  pickVoice: pickVoiceAction,
  stage: stageAction,
  handBack: handBackAction,
  keptTakes: keptTakesAction,
  addTrack: addTrackAction,
  dropTrack: dropTrackAction,
  keepWalk: keepWalkAction,
  dropWalk: dropWalkAction,
  check: checkGameAction,
};

type Search = Promise<{ readonly play?: string | readonly string[] }>;

export default async function GamePage({ params, searchParams }: { readonly params: Promise<{ readonly slug: string }>; readonly searchParams: Search }) {
  await connection();
  const { slug } = await params;
  const { play } = await searchParams;
  let view: RoomView | undefined;
  let failure: string | undefined;
  try {
    view = await serverGames().room(decodeURIComponent(slug));
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  if (failure !== undefined) {
    return (
      <div className={r.desk}>
        <ErrorLine message={`game ${slug}: ${failure}`} live />
      </div>
    );
  }
  if (view === undefined) notFound();
  const live = roomLive(view.game, view.side);
  const asked = typeof play === "string" ? play : undefined;
  const playFrom = asked === undefined ? undefined : asked !== "" && view.game.screens.some((s) => s.id === asked) ? asked : view.game.start;
  return <Room view={view} live={live} keys={roomKeys(view, live)} acts={ACTS} {...(playFrom === undefined ? {} : { playFrom })} />;
}
