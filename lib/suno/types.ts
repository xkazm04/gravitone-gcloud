// THE SUNO WIRE TYPES — shared by the browser driver (lib/suno/driver.ts), the
// queue + store (lib/sound/suno/*), the routes (app/api/sound/suno/**) and the
// audio adapter (lib/board/sources/audio.ts). Pure types and constants: this
// module is imported by client code and must never import node: or name a
// server-only env var.
//
// Absent-value convention: optional keys are OMITTED. `audioUrl`, `imageUrl`
// and `durationS` are `null` (not omitted) when Suno has not exposed them yet,
// because a clip that is still rendering is a known state, not a missing key.

/** The two models every job renders on. Ids are ours; the picker's visible
 *  labels live in SUNO_MODEL_LABEL and are confirmed against the live page. */
export type SunoModel = "v6" | "v6-wild";
export const SUNO_MODELS: readonly SunoModel[] = ["v6", "v6-wild"];
export const SUNO_MODEL_LABEL: Record<SunoModel, string> = { v6: "v6", "v6-wild": "v6-wild" };

/** What a Suno custom create takes. Instrumental = lyrics "[Instrumental]". */
export interface SunoFields {
  title?: string;
  style: string;
  lyrics?: string;
  exclude?: string;
}

export interface SunoLane {
  /** The group axis id the value belongs to ("group", "genre", ...). */
  axis: string;
  value: string;
}

export type SunoProposalOrigin = "custom" | "llm" | "riff" | "hunt";

export interface SunoProposal {
  id: string;
  fields: SunoFields;
  lane: SunoLane;
  origin: SunoProposalOrigin;
  /** The proposal a riff varied, or the hunt node a hunt proposal came from. */
  sourceId?: string;
  createdAt: number;
  /** Why the model drafted it — one line, shown in detail only. */
  note?: string;
  /** The last job's failure, kept so a returned card says why. */
  error?: string;
}

export type SunoPhase = "attaching" | "composing" | "creating" | "rendering" | "collecting";

export const SUNO_PHASE_WORD: Record<SunoPhase, string> = {
  attaching: "opening suno",
  composing: "filling the form",
  creating: "creating",
  rendering: "rendering",
  collecting: "collecting clips",
};

export type SunoJobState = "queued" | "active" | "done" | "failed" | "cancelled";

export interface SunoJob {
  id: string;
  proposalId: string;
  /** A snapshot: editing the proposal later does not rewrite a job. */
  fields: SunoFields;
  lane: SunoLane;
  state: SunoJobState;
  phase?: SunoPhase;
  /** The model the driver is on right now (with `phase`), for "creating v6-wild". */
  model?: SunoModel;
  models: SunoModel[];
  /** The kernel job driving it, once launched (lib/producers/suno.ts): its
   *  state is the running truth; this record keeps the clips. */
  job?: string;
  enqueuedAt: number;
  startedAt?: number;
  endedAt?: number;
  error?: string;
  clipIds: string[];
}

/** What the driver hands back per clip — a REFERENCE, never a file. */
export interface SunoClipRef {
  songId: string;
  /** https://suno.com/song/<songId> */
  url: string;
  audioUrl: string | null;
  imageUrl: string | null;
  title: string;
  durationS: number | null;
}

export type SunoVerdict = "keep" | "drop";

/** Where a clip came from: rendered by our queue, or imported from the
 *  operator's Suno library (made by hand on suno.com, or before the queue). */
export type SunoClipOrigin = "queue" | "library";

export type SunoClip = SunoClipRef & {
  id: string;
  origin: SunoClipOrigin;
  /** The job that rendered it; null for a library clip. */
  jobId: string | null;
  /** One of ours for a queue clip; Suno's own label for a library clip
   *  ("v6", "v6-wild", "v4.5", ...). Read it through sunoModelLabel(). */
  model: SunoModel | (string & {});
  createdAt: number;
  verdict: SunoVerdict | null;
  /** Which driver made it: absent on a library clip, a dry stand-in and any record older than the field. */
  driver?: "api" | "browser";
  /** What it was made from: the job's fields for a queue clip, Suno's stored
   *  title / style tags / lyrics / negative tags for a library clip. `style`
   *  is "" when Suno holds none (an upload, a cover with no tags). */
  prompt?: SunoFields;
  /** Set when the operator moves the clip to another lane; wins over the
   *  job's lane. A library clip without one is ungrouped. */
  lane?: SunoLane;
  /** Spark suno-backfill: the words the song was asked for on suno.com (Suno's
   *  `metadata.description`), verbatim. Omitted when Suno holds none. */
  brief?: string;
  /** Spark suno-backfill: the release genre a distributor takes (@gt/domain/release
   *  GENRES); the `lane` carries the finer house genre. Omitted when unset. */
  releaseGenre?: string;
  /** Spark suno-backfill: sub-genre tags under the clip's genre lane
   *  ("big beat", "breakbeat hardcore"). Omitted when none were given. */
  tags?: string[];
  /** Spark audio-compose-unify WP3a: the section structure a person recorded for it
   *  (@gt/domain/track TrackFacts.structure). Omitted when none. */
  structure?: string;
  /** When a person archived it (ISO): hidden from every desk and list, the record kept
   *  (lib/sound/archive.ts). Omitted while live. */
  archivedAt?: string;
  /** Spark rubric-song-trees: the rubric's scores on a clip no take was pulled from (lib/sound/songTrees.ts
   *  scoreTrack), whole 1-10 per music dimension, null a cleared one. Omitted when never scored. */
  ratings?: Record<string, number | null>;
};

/** A kept Suno song no take has been mastered from yet: the "Take picked,
 *  next: Mastering" row a production canvas draws. */
export interface SongAwaitingMaster {
  clipId: string;
  songId: string;
  title: string;
  url: string;
  imageUrl: string | null;
  durationS: number | null;
  model: string;
  createdAt: number;
  style: string;
  releaseGenre?: string;
  brief?: string;
  tags?: string[];
  /** The take pulled from it, when its mp3 is already in the store; null means
   *  Mastering starts with the priced pull. */
  takeId: string | null;
}

/** Songs waiting at Mastering, grouped by the clip's genre lane. Groups are
 *  ordered by name; a clip with no genre lane is in `ungenred`. */
export interface SongsAwaitingMaster {
  groups: { genre: string; songs: SongAwaitingMaster[] }[];
  ungenred: SongAwaitingMaster[];
  total: number;
}

/** What the driver reads per clip of the operator's Suno library. */
export interface SunoLibraryClip extends SunoClipRef {
  /** Suno's label for the model, normalised ("v6", "v6-wild", "v4.5"). */
  model: string;
  prompt: SunoFields;
  /** Suno's created_at, epoch ms. */
  createdAt: number;
}

/** POST /api/sound/suno/library */
export interface SunoImportResult {
  added: number;
  skipped: number;
  /** Clips the library listed (complete, not trashed). */
  total: number;
}

/** A model's visible label: ours from SUNO_MODEL_LABEL, a library clip's raw. */
export const sunoModelLabel = (model: string): string => (SUNO_MODEL_LABEL as Record<string, string>)[model] ?? model;

export type SunoDriverHealth = { ok: true } | { ok: false; reason: string };

/** The queue's switch. It drains only while `running`: a browser spending
 *  credits is started and stopped by the operator, never by an enqueue.
 *  `interrupted` is set when a process died mid-create - that model may have
 *  been spent on Suno already - and switches the queue off until the operator
 *  starts it again (which clears it). */
export interface SunoQueueState {
  running: boolean;
  interrupted?: string;
}

/** GET /api/sound/suno */
export interface SunoSnapshot {
  proposals: SunoProposal[];
  jobs: SunoJob[];
  clips: SunoClip[];
  driver: SunoDriverHealth;
  queue: SunoQueueState;
}

/** POST /api/sound/suno/clear - housekeeping on our records only; nothing on
 *  suno.com is touched. A running job is never cancelled and a queued
 *  proposal is never removed: those are `skipped`. */
export interface SunoClearRequest {
  proposalIds?: string[];
  jobIds?: string[];
  clipIds?: string[];
}
export interface SunoClearResult {
  removed: number;
  cancelled: number;
  skipped: number;
}

/** The CDP port the dedicated profile listens on (Leonardo's was 9333). */
export const SUNO_CDP_PORT = 9334;
