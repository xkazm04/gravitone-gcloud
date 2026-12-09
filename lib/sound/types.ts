// Wire types for the sound store — the Sound lab's three modules (Triage,
// Arrangement, Hunt), the Library's Audio tab, and the headless CLI an agent
// drives (pipeline/sound.mts) all read and write these shapes
// (platform-consolidation spark, round 4, 2026-10-05).
//
// The store is FILE-BACKED (foundry-out/sound/, behind /api/sound/*) because
// agents must be able to generate into Triage and pick from Finalized without a
// browser; the verdict/lesson ledger is git-tracked (pipeline/sound/ledger.json)
// so what the team learned about prompting travels between machines.
//
// Absent-value convention: `null` = unknown / not measured / not set. Never 0,
// never an omitted key.

import type { Genre } from "@gt/domain/release";

import type { CueBrief } from "@/lib/music/types";

export type SoundKind = "music" | "sfx";
export type ProviderId = "elevenlabs" | "suno" | "local";

/** Who put the take in the store. `fixture` rows are design samples: shown, but
 *  excluded from the ledger, the insights and the agents' default listing.
 *  `score` is a production cue rendered from the studio's Score step — a real
 *  take, judged and ledgered like any other (MUSIC-B, 2026-10-05). */
/** Spark audio-compose-unify S2: `cover` - a cover desk's picked render or filed remix, continued in Compose;
 *  `master` - a mastered version of a take (parentId = the source), written by the audio-master job. */
export type TakeOrigin = "agent" | "lab" | "hunt" | "import" | "suno-return" | "fixture" | "score" | "library" | "cover" | "master";

/** `proven` is never stored — it is read off a kept take's mean score (≥ 7). */
export type Verdict = "unjudged" | "kept" | "rejected";

/** Arrangement's x-axis. A take enters `pending` when it is kept. `remaster`
 *  and `edit` are MANUAL stages today: the operator takes the file to Suno's
 *  studio and drops the result back, which lands as a new version (parentId). */
export type Stage = "pending" | "remaster" | "edit" | "finalized";
export const STAGES: readonly Stage[] = ["pending", "remaster", "edit", "finalized"];

/** How a provider produced the take. `cue` is a Score cue rendered from its
 *  CueBrief through lib/music/plan.ts's doctrine — a plan the server derived,
 *  never one the browser typed. */
export type SoundOp = "compose" | "plan" | "section-edit" | "sfx" | "manual" | "cue";

/** Rubric dimensions per kind, each scored 1–10 or null. */
export const RUBRIC: Record<SoundKind, readonly string[]> = {
  music: ["melody", "instrument_choice", "instrument_quality"],
  sfx: ["event_match", "sound_quality", "loop_seam"],
};

/** Reject reasons: the registry's generated-audio defect taxonomy
 *  (media-generation / generated-music-acceptance / generated-audio-defect-taxonomy),
 *  plus two brief-level misses. Codes are the wire values. */
export const DEFECTS = [
  "smeared-transients",
  "vocal-garble",
  "section-bleed",
  "tempo-instability",
  "broken-ending",
  "loop-seam",
  "spectral-imbalance",
  "phase-width",
  "confident-hallucination",
  "off-brief",
  "wrong-event",
  // Technical (2026-10-24, spark audio-labelling): the human label for what the triage detectors
  // measure (@gt/domain/audio.triage CHECK_DEFECT) - clipping or true-peak overs, a level out of
  // its usable range, dead air inside the take, a length off the brief.
  "clipping",
  "level",
  "dead-air",
  "wrong-length",
] as const;
export type DefectCode = (typeof DEFECTS)[number];

/** Prompt techniques a take was briefed with — the registry's technique slugs
 *  (music-prompt-composition, sound-effect-generation) plus plain forms.
 *  This is the axis the lessons are learned along. */
export const TECHNIQUES: Record<SoundKind, readonly string[]> = {
  music: [
    "single-sentence",
    "tag-list",
    "section-plan-as-the-brief",
    "sonic-style-vocabulary",
    "negative-styles",
    "duration-and-tempo-locking",
    "reference-track-anchoring",
    "lyrics-for-singability",
  ],
  sfx: ["single-sentence", "envelope-first-briefing", "layered-element-assembly", "loop-seam-acceptance", "picture-as-timing-brief", "trailer-punctuation-grammar"],
};

export interface SoundTerms {
  genre: string[];
  mood: string[];
  instrument: string[];
  /** sfx only. */
  sfxCategory: string | null;
}

export interface SoundFile {
  /** Relative to the store root; served by GET /api/sound/takes/[id]/file. */
  path: string;
  mime: string;
  bytes: number;
}

export interface MeasuredSound {
  tempoBpm: number | null;
  key: string | null;
  /** RMS of the analysed window, 0..1 (app/library/audio/analysis.ts). The
   *  Library's band word (high / medium / low) is read off this number, never
   *  stored beside it. */
  energy: number | null;
  /** The decoded file's length in seconds — what the bytes ARE, beside the
   *  take's `durationS` (what the brief asked for). Closeout r4, additive. */
  durationS: number | null;
  /** Integrated loudness / true peak, when measured (ffprobe/ebur128 or browser). */
  lufs: number | null;
  truePeakDb: number | null;
}

export interface SoundTake {
  id: string;
  kind: SoundKind;
  title: string;
  provider: ProviderId;
  op: SoundOp;
  origin: TakeOrigin;
  technique: string[];
  prompt: string;
  negative: string | null;
  terms: SoundTerms;
  /** What the brief ASKED for. */
  tempoBpm: number | null;
  key: string | null;
  durationS: number | null;
  loop: boolean | null;
  /** null for a fixture row that never had bytes. */
  file: SoundFile | null;
  peaks: number[] | null;
  measured: MeasuredSound | null;
  ratings: Record<string, number | null>;
  verdict: Verdict;
  reasons: DefectCode[];
  note: string | null;
  /** null until kept. */
  stage: Stage | null;
  /** Arrangement's y-axis row (a genre group, or an sfx category group). */
  group: string | null;
  /** The library label a finalized take carries — what agents select by. */
  label: string | null;
  /** What the take is FOR - where it would ship ("ambience bed looped under narration"). Optional:
   *  a take made before 2026-10-24 has none, and every reader treats absent as not stated. */
  use?: string | null;
  /** What it was briefed to achieve and which triage checks it puts to the test - the goal a
   *  listener compares the take against (operator, 2026-10-24: a pile without it reads as an API
   *  smoke test, not as a test of anything). */
  aim?: string | null;
  parentId: string | null;
  huntId: string | null;
  nodeId: string | null;
  songId: string | null;
  /** Spark audio-compose-unify S2: the cover (lib/sound/cover, `cov-` + 12 hex) this take was filed from. Absent: none. */
  coverId?: string;
  /** The provider's composition plan, verbatim (lib/music WirePlan), when it gave one. */
  plan: unknown | null;
  /* ── the Library's facts (closeout r4, additive) — once kept per browser in
   *    app/library/audio/soundAnnex.ts (deleted), now on the take itself so
   *    every reader on every machine sees the same links. ── */
  /** The reference track (app/library/audio/audioRefs.ts id) the brief was anchored on. */
  referenceTrackId: string | null;
  /** The prompt round (app/library/audio/book.ts Round id) the take was drafted in. */
  promptRound: string | null;
  /** The Suno draft a returned file answers. */
  draftId: string | null;
  /** The one change a fan-out made to produce this take. */
  variation: { axis: string; diff: string[] } | null;
  /** A section edit's per-section modes, as the lab sent them. */
  editModes: string[] | null;
  /** The file's name as it arrived (an upload, a return), verbatim. */
  fileName: string | null;
  /** The studio project and Score cue (spot id) a `score` take was rendered
   *  for — provenance, so a cue's takes can be listed from the store. null for
   *  every other take. Which take a cue USES is not here: that decision lives
   *  on the spot (app/_phases/score/spots.ts `takeIds` / `activeTakeId`), so an
   *  adopted lab take needs no linkage of its own. */
  projectId: string | null;
  cueId: string | null;
  createdAt: string;
  judgedAt: string | null;
  finalizedAt: string | null;
  /* ── a track's recorded facts (spark audio-compose-unify WP3a, @gt/domain/track) - absent is omitted ── */
  /** The section structure, as Suno's lyrics box takes it ("[Intro] ... [Drop]"). */
  structure?: string;
  /** The release genre a distributor takes; the house genre is `terms.genre[0]`. */
  releaseGenre?: Genre;
  /** When a person archived it (ISO): hidden from every desk and list, files kept (lib/sound/archive.ts). */
  archivedAt?: string;
  /** Where the song lives on suno.com, recorded by a person or pipeline/suno-link-backfill.mts (@gt/domain/track SUNO_URL). */
  sunoUrl?: string;
}

/** A track-facts write on a take (lib/sound/trackFacts.ts) and the patch route's new keys: `terms` carries only
 *  `genre`; a null `structure` / `releaseGenre` / `archivedAt` deletes the key. */
export type TakeFactsPatch = {
  prompt?: string;
  terms?: Pick<SoundTerms, "genre">;
  structure?: string | null;
  releaseGenre?: Genre | null;
  archivedAt?: string | null;
  sunoUrl?: string | null;
};

/** Everything a take's patch may carry: the judgement and Library keys, and the track facts. */
export type TakeWrite = TakePatch & TakeFactsPatch;

export type TakePatch = Partial<
  Pick<
    SoundTake,
    | "title"
    | "ratings"
    | "verdict"
    | "reasons"
    | "note"
    | "stage"
    | "group"
    | "label"
    | "use"
    | "aim"
    | "peaks"
    | "measured"
    | "referenceTrackId"
    | "promptRound"
    | "draftId"
    | "variation"
    | "editModes"
    | "fileName"
  >
>;

export interface GenerateRequest {
  kind: SoundKind;
  provider: "elevenlabs";
  op: Exclude<SoundOp, "manual">;
  prompt: string;
  negative: string | null;
  durationS: number;
  loop: boolean | null;
  /** sfx only: the vendor's prompt_influence, 0..1 (low = fishing, high = to
   *  the letter). null = the vendor's default. Closeout r4, additive. */
  promptInfluence: number | null;
  technique: string[];
  terms: SoundTerms;
  tempoBpm: number | null;
  key: string | null;
  origin: Extract<TakeOrigin, "agent" | "lab" | "hunt" | "score" | "library">;
  /** cue only: the Score cue's brief. The plan is derived from it server-side
   *  (lib/music/plan.ts cueToPlan), so `prompt`/`durationS`/`plan` are not read. */
  cue?: CueBrief | null;
  /** cue (required) and a score section-edit (inherited from the source). */
  projectId?: string | null;
  cueId?: string | null;
  /** library only (optional): the take a Library variation was fanned out
   *  from, the Library draft the render answers, and the one change it made —
   *  filed on the take so a verdict says which axis mattered. */
  parentId?: string | null;
  draftId?: string | null;
  variation?: { axis: string; diff: string[] } | null;
  /** section-edit only. */
  sourceTakeId: string | null;
  editModes: string[] | null;
  /** plan only: a drafted plan to render. */
  plan: unknown | null;
  huntId: string | null;
  nodeId: string | null;
  title: string | null;
  /** Filed on the take (SoundTake.use / .aim): where it would ship, and what it was briefed to achieve. */
  use?: string | null;
  aim?: string | null;
}

/** One cell of the strengths map: how a provider fares on one term or technique. */
export interface InsightCell {
  kind: SoundKind;
  provider: ProviderId;
  facet: "genre" | "mood" | "instrument" | "sfxCategory" | "technique";
  value: string;
  n: number;
  kept: number;
  rejected: number;
  /** Mean of rubric means over the takes that carried a score; null when none did. */
  meanScore: number | null;
  /** How many of the n takes carried a score: the sample the mean stands on. */
  scored: number;
  topDefect: DefectCode | null;
}

export interface Lesson {
  id: string;
  kind: SoundKind;
  source: "triage" | "hunt";
  provider: ProviderId | null;
  huntId: string | null;
  /** One sentence: "when X, brief Y, because Z". */
  claim: string;
  technique: string[];
  /** `scored`: the takes the mean stands on; null on a lesson persisted before it was counted. */
  evidence: { n: number; keepRate: number | null; meanScore: number | null; scored: number | null; takeIds: string[] };
  /** Who confirmed it — a lesson is never written without a human. */
  confirmedAt: string;
}

export type HuntNodeState = "idea" | "rendering" | "rendered" | "awaiting-return" | "failed";

export interface HuntNode {
  id: string;
  parentId: string | null;
  /** What this branch varies, e.g. "tempo", "instrument swap", "technique". */
  axis: string;
  label: string;
  rationale: string;
  provider: ProviderId;
  technique: string[];
  prompt: string;
  negative: string | null;
  durationS: number;
  /* ── what the leaf asks for, as fields (closeout r4, additive) — drafted by
   *    the sound-hunt turn so a render never re-reads its own prompt text.
   *    A hunt stored before these existed reads them as null / empty. ── */
  /** sfx: a seamless loop (true) or a one-shot (false); music: null. */
  loop: boolean | null;
  terms: SoundTerms;
  /** music: the tempo the prompt locks; sfx: always null. */
  tempoBpm: number | null;
  /** music: the key the prompt names; sfx: always null. */
  key: string | null;
  state: HuntNodeState;
  takeIds: string[];
  winner: boolean;
  error: string | null;
}

export interface Hunt {
  id: string;
  kind: SoundKind;
  /** The operator's problem or idea, verbatim. */
  idea: string;
  createdAt: string;
  nodes: HuntNode[];
  /** The text engine's provenance for the drafted map (lib/text). */
  draftedBy: string | null;
  lessonId: string | null;
}

export interface SoundGroups {
  music: string[];
  sfx: string[];
}
