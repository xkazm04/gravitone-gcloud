// THE REPERTORY'S WIRE TYPES - one sketch is DATA played by a standing kit (spark robot-repertory, stage 1;
// contest robot-world-strategy, winner "Repertory"). A sketch names cast, cards, marks and sounds by id; the
// kit holds what the ids mean. Nothing here reads a disk: lib/rep/paths.ts says where things live and
// lib/rep/kit.ts reads them.
//
// THE ABSENT VALUE IS AN OMITTED KEY. Never null, never 0: a beat with no caption has no `say`, a gate that
// could not measure answers `unmeasured` and never `pass` (registry law: unmeasured is not pass).

export const REP_WIDTH = 1080;
export const REP_HEIGHT = 1920;
export const REP_FPS = 30;

export const SKETCH_STATES = ["pitch", "kept", "animatic", "finishing", "gated", "short", "private", "public", "killed", "held-back", "dropped"] as const;
export type SketchState = (typeof SKETCH_STATES)[number];

export const SKETCH_FORMATS = ["sketch", "staged-scene"] as const;
export type SketchFormat = (typeof SKETCH_FORMATS)[number];

export const CAMS = ["wide", "cut-in"] as const;
export type Cam = (typeof CAMS)[number];

/** One moment of a sketch. `t` is seconds from the start; a beat holds until the next beat of the same `who`. */
export interface Beat {
  readonly t: number;
  /** A cast id of the kit. */
  readonly who: string;
  /** A pose card of that cast member. */
  readonly card: string;
  /** A mark of the sketch's set; omitted = where this cast member already stands. */
  readonly at?: string;
  readonly cam?: Cam;
  /** The caption, and the words the tone speech is timed to. */
  readonly say?: string;
  /** A hit id of the shelf, placed at `t`. */
  readonly hit?: string;
  /** Seconds this beat is DECLARED to stand still; the hold gate allows exactly this. */
  readonly hold?: number;
  /** The beat that lands the joke. Exactly one per sketch, in the last three seconds. */
  readonly button?: true;
}

export interface Sketch {
  readonly id: string;
  readonly format: SketchFormat;
  readonly state: SketchState;
  /** An id of the engine deck; `test` until the deck exists (stage 2). */
  readonly engine: string;
  /** Which law of the swap it plays (bible.json), 1-based. */
  readonly law?: number;
  readonly set: string;
  /** The art the cards and plates are read from; `house` is the kit's own. */
  readonly skin: string;
  /** A bed id of the shelf, played whole from 0; omitted = no bed. */
  readonly bed?: string;
  readonly pitch: { readonly coldOpen: string; readonly button: string };
  readonly beats: readonly Beat[];
  /** The sketch's length. Frames = round(seconds * REP_FPS). */
  readonly seconds: number;
  readonly newTurns?: { readonly used: number; readonly cap: number };
}

export const TONE_WAVES = ["sine", "square", "triangle"] as const;
export type ToneWave = (typeof TONE_WAVES)[number];

/** A cast member's tone-speech profile: one pitched tone a syllable, `stepHz` apart around `baseHz`. */
export interface Voice {
  readonly baseHz: number;
  readonly stepHz: number;
  readonly wave: ToneWave;
}

export interface CastMember {
  readonly id: string;
  readonly name: string;
  readonly voice: Voice;
  /** The pose cards this member has, by id: `kit/cast/<id>/cards/<pose>.png`. */
  readonly cards: readonly string[];
}

/** A named place to stand: x, y are the card's feet in set pixels (1080x1920), scale multiplies the card. */
export interface Mark {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export interface StageSet {
  readonly id: string;
  /** Back to front, set-relative: `plate-0.png`, `plate-1.png`. */
  readonly plates: readonly string[];
  readonly marks: readonly Mark[];
}

export interface Kit {
  readonly cast: readonly CastMember[];
  readonly sets: readonly StageSet[];
  /** Skin ids besides `house`. */
  readonly skins: readonly string[];
  readonly beds: readonly string[];
  readonly hits: readonly string[];
}

export const SHELF_KINDS = ["bed", "hit"] as const;
export type ShelfKind = (typeof SHELF_KINDS)[number];

/** One sound on the shelf. A sound with no `source` and `licence` is not on the shelf. */
export interface ShelfEntry {
  readonly id: string;
  /** Shelf-relative: `hits/servo-short.wav`. */
  readonly file: string;
  readonly kind: ShelfKind;
  /** Where it came from: a URL, or `made here` for a sound this studio recorded or synthesised. */
  readonly source: string;
  readonly licence: string;
  readonly lufs: number;
  readonly peakDb: number;
  readonly seconds: number;
}

export const GATES = ["kit", "shape", "holes", "holds", "captions", "sound", "button"] as const;
export type GateName = (typeof GATES)[number];
export const GATE_STATUSES = ["pass", "fail", "unmeasured"] as const;
export type GateStatus = (typeof GATE_STATUSES)[number];

export interface GateResult {
  readonly gate: GateName;
  readonly status: GateStatus;
  /** What was measured, in the work's terms: the number, the second, the id. */
  readonly detail: string;
}

/** `gates.json` beside a sketch. `of` is the sha256 of the file the gates read. */
export interface GateReport {
  readonly sketch: string;
  readonly of: string;
  readonly at: string;
  readonly results: readonly GateResult[];
}

/** One placed sound of a mix. */
export interface Track {
  readonly file: string;
  readonly startS: number;
  /** Omitted = 0 dB. */
  readonly gainDb?: number;
}

/** The four takes of the sound proof, in the order the owner hears them. */
export const SOUND_TAKES = ["bed", "bed-captions", "bed-captions-tones", "all"] as const;
export type SoundTake = (typeof SOUND_TAKES)[number];

export const VERDICT_STAGES = ["gag", "style", "sound", "pitch", "animatic", "short", "decision"] as const;
export type VerdictStage = (typeof VERDICT_STAGES)[number];
export const VERDICTS = ["keep", "pass", "finish", "fix", "kill", "rework", "drop", "pick"] as const;
export type VerdictWord = (typeof VERDICTS)[number];

/** A verdict as the desk page stores it: collection `rep`, doc id `<item>--<stage>`. Only the owner writes one. */
export interface Verdict {
  readonly stage: VerdictStage;
  /** Absent when only a note or an edited field was written, or the owner took the verdict back. */
  readonly verdict?: VerdictWord;
  readonly note?: string;
  /** Fields the owner rewrote on the card, by name. */
  readonly text?: Readonly<Record<string, string>>;
  readonly at: string;
}

/** One line of `ledger/image-turns.jsonl`. */
export interface ImageTurn {
  readonly at: string;
  /** What the turn drew: `cast/<id>/cards/<pose>`, `cast/<id>/sheet`, `sets/<id>/plate-0`. */
  readonly what: string;
  readonly skin: string;
  /** The sketch that asked, when one did. */
  readonly sketch?: string;
  readonly ok: boolean;
  readonly seconds: number;
}

/** Refused work, said in one sentence. The CLI prints `message` and exits 1. */
export class RepError extends Error {
  override readonly name = "RepError";
}
