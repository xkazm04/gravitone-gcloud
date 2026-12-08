// A TAKE'S VERDICT AND STAGE, A CLOSED VOCABULARY. The sound store (lib/sound/types.ts) owns the
// unions; this is the kit's spelling of them, and read.ts assigns the store's values to it, so a
// verdict the store grows fails the typecheck at that door instead of rendering as a raw string.
// One table gives each member its label and tone. A value that arrives anyway (a hand-edited
// store, an older build) draws as an honest "unknown" mark and never throws.
import type { Tone } from "../chip/tone.ts";
import type { Stage } from "./arrange.ts";

export const TAKE_VERDICTS = ["unjudged", "kept", "rejected"] as const;
export type TakeVerdict = (typeof TAKE_VERDICTS)[number];
export type TakeStage = Stage;

export type TakeMark = { readonly label: string; readonly tone: Tone };

/** `null`: the resting member, drawn as nothing (an unjudged take, a take still pending). */
const VERDICT_MARKS: Readonly<Record<TakeVerdict, TakeMark | null>> = {
  unjudged: null,
  kept: { label: "kept", tone: "emerald" },
  rejected: { label: "rejected", tone: "rose" },
};

const STAGE_MARKS: Readonly<Record<TakeStage, TakeMark | null>> = {
  pending: null,
  remaster: { label: "remaster", tone: "neutral" },
  edit: { label: "edit", tone: "neutral" },
  finalized: { label: "finalized", tone: "neutral" },
};

const UNKNOWN: TakeMark = { label: "unknown", tone: "amber" };

const known = <K extends string>(table: Readonly<Record<K, TakeMark | null>>, value: string): value is K => Object.hasOwn(table, value);

/** The verdict's mark, null when nothing is drawn, "unknown" for a value outside the vocabulary. */
export function verdictMark(verdict: string): TakeMark | null {
  return known(VERDICT_MARKS, verdict) ? VERDICT_MARKS[verdict] : UNKNOWN;
}

/** The stage's mark; a take with no stage (null) draws nothing. */
export function stageMark(stage: string | null): TakeMark | null {
  if (stage === null) return null;
  return known(STAGE_MARKS, stage) ? STAGE_MARKS[stage] : UNKNOWN;
}
