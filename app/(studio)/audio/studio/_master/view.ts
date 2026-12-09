// THE MASTER STAGE'S VIEW CONTRACT (spark audio-compose-unify S2, WP0): what the server reads for one take and hands
// the stage's client island, and the acts it calls. WP6's engine builder fills it from the store and the job;
// the stage's look (prototyped, then wired) draws only this. Pure types: safe on both sides.
import type { MasterRecipe } from "@gt/domain/release";

/** Loudness with its basis (registry generated-music-acceptance: a number without its basis is unmeasured). */
export type Loudness = { readonly lufs: number; readonly dbtp: number; readonly basis: "integrated, whole file" };

export type MasterTrack = {
  readonly takeId: string;
  readonly title: string;
  readonly durationS: number | null;
  /** The take's audio, playable (`/api/sound/takes/<id>/file`). */
  readonly href: string;
  readonly loudness: Loudness | null;
  /** The take's waveform, 0..1, read on the server (spark audio-compose-unify S3): the take's stored peaks, else its
   *  ingest measure; a master's are taken from its FLAC at job time. Absent: the strip decodes the file to draw it. */
  readonly peaks?: readonly number[];
};

/** What tone-1's EQ aimed at: the house genre's average of `n` kept local files, or the Misu Vol 2 album shape. */
export type MasterReference =
  | { readonly kind: "genre"; readonly genre: string; readonly n: number }
  | { readonly kind: "misu"; readonly reason: "no house genre" | "under three local files" };

export type MasterState =
  | { readonly kind: "none" }
  | { readonly kind: "running"; readonly runId: string; readonly startedAt: string }
  | { readonly kind: "failed"; readonly runId: string; readonly error: string }
  | { readonly kind: "done"; readonly master: MasterTrack; readonly recipe: MasterRecipeName };

/** The recipe a master was made with (tone-1 until 2026-11-24, deep-1 since), or a press of Master would run. */
export type MasterRecipeName = MasterRecipe;

export type MasterView = {
  /** What a press of Master would run (spark audio-compose-unify S3), so the stage names it before there is a version. */
  readonly recipe: MasterRecipeName;
  readonly source: MasterTrack;
  readonly reference: MasterReference;
  readonly state: MasterState;
  /** Which one the person kept, once they did (absent: not decided). */
  readonly kept?: "master" | "original";
  /** The conversation and the release this stage was opened from, carried on to Package. */
  readonly session: string | null;
  readonly release: string | null;
  /** The gain that plays the louder of the two at the quieter's level (dB, <= 0, per side), so the A/B is by ear. */
  readonly matched: { readonly sourceDb: number; readonly masterDb: number } | null;
};

export type MasterAnswer<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

export type MasterActs = {
  /** Start the audio-master job on the source take; the stage polls until state is done or failed. */
  readonly run: (q: { readonly takeId: string }) => Promise<MasterAnswer<{ readonly runId: string }>>;
  /** Keep one: "master" keeps the version (the source stays as its parent); "original" archives the master version. */
  readonly keep: (q: { readonly sourceId: string; readonly masterId: string; readonly choice: "master" | "original" }) => Promise<MasterAnswer<{ readonly keptId: string }>>;
};
