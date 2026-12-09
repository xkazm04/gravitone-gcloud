// THE ROOM'S LIVE READ, as the client gets it (spark games S2 WP6a; ./read.ts builds it on the server). Plain
// serialisable data. Absent = key omitted.
import type { SayWalk } from "@gt/domain/game.schema";
import type { JobState } from "@gt/domain/job";

import type { CastLine } from "../../../../../lib/games/castRead.ts";

/** The agent at this game: its token used inside the window, a token gone quiet, or no token at all. */
export type RoomPresence = "listening" | "idle" | "none";

export type RoomJob = {
  readonly jobId: string;
  readonly producer: "game-art" | "game-lines";
  readonly state: JobState;
  readonly dry: boolean;
  /** The screens it draws or voices; for lines, `screenId/lineId` per line. */
  readonly screens: readonly string[];
  readonly lines: readonly string[];
  /** (S3 WP-L3) The art style it draws a sample for, and the HUD it draws ornaments for, by id. */
  readonly samples: readonly string[];
  readonly ornaments: readonly string[];
  /** The job's error, verbatim. */
  readonly error?: string;
};

export type RoomCandidate = { readonly id: string; readonly label: string; readonly url: string };

export type RoomRound = {
  readonly jobId: string;
  readonly state: JobState;
  readonly dry: boolean;
  readonly candidates: readonly RoomCandidate[];
  readonly error?: string;
  /** The owner's pick of this round and its create job. */
  readonly pick?: { readonly jobId: string; readonly candidateId: string; readonly state: JobState; readonly error?: string };
};

export type RoomLive = {
  readonly side: "fixture" | "real";
  /** The ledger seq this render read at; the live feed continues from it. */
  readonly head: number;
  readonly presence: RoomPresence;
  /** The owner's newest say has no turn answering it yet. */
  readonly waiting: boolean;
  readonly turn?: {
    readonly text: string;
    readonly at: string;
    readonly screens?: readonly string[];
    readonly receiptId?: string;
    /** tiger C1: the say it answers was said from play - the screen and the walk to it, which play again on the new game. */
    readonly there?: { readonly focus: string; readonly walk: SayWalk };
  };
  readonly say?: { readonly text: string; readonly at: string; readonly focus?: string };
  /** The newest say a turn has answered (and with it every earlier say): its turn id and when it was said. */
  readonly answered?: { readonly turnId: string; readonly at: string };
  /** The game's art and lines jobs, newest first. */
  readonly jobs: readonly RoomJob[];
  /** Each speaker's newest casting round in figures, by role id or `narrator`. */
  readonly casting: Readonly<Record<string, CastLine>>;
  /** Each role's newest round of five designed previews, the casting before the slate, by role id. */
  readonly rounds: Readonly<Record<string, RoomRound>>;
  /** Takes whose line was edited since they were billed, as `screenId/lineId/takeId`. */
  readonly stale: readonly string[];
  /** GRAVITONE_DRY_ONLY holds this process: a live confirm is refused. */
  readonly dryOnly: boolean;
  /** The store's sentence when it could not be read. */
  readonly note?: string;
};
