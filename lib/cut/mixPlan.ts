// THE LAY'S ARGV AND THE MIX'S PURE HELPERS (spark audio-control) - what lib/producers/productionCutActs.ts hands ffmpeg,
// and what lib/producers/productionMix.ts resolves for a screen, both from one source so the plan a person hears in the
// browser and the cut the job lays cannot drift apart.
//
// Moved here from productionCutActs.ts unchanged (layArgs, layMeasureArgs, lineStarts, SCORE_BED_DB, FALLBACK_LEAD_S),
// so that file keeps its acts under the 400-line rule; it re-exports them. With no mix every argv is byte-identical to the
// one before this spark (tests/next-server/production-mix.test.ts, THE GOLDEN).
//
// THE BED-ONLY LAY. No lines: the native sound stays, at -5 dB under whatever is laid over it (a bed, placed effects),
// limited. Placed effects join on their own bus (dialogueMix.ts fxChains), the same chains the dialogue mix uses; the IR
// is an input only when an effect wants the room.

import { AppError } from "@gt/domain/errors";
import type { MixBus, MixClip } from "@gt/domain/production.mix";

import { AD_LOUDNESS_TARGET_LUFS } from "../adRender";
import { dialogueMeasureArgs, dialogueMixArgs, fxChains, fxRooms, type DialogueLine, type DialogueSfx, type LoudnormMeasure } from "./dialogueMix";
import { DUCK } from "./narrationMix";

/** A score or music master under dub lines: today's static level, now ducked under the voice. */
export const SCORE_BED_DB = -14;
/** The lead a line is laid with when its first speech could not be measured: a guess at its leading silence. */
export const FALLBACK_LEAD_S = 0.2;
/** The native sound under a bed or effects laid without lines. */
const NATIVE_UNDER_DB = -5;

/** Every bus value as the lay applies it with nothing set: DUCK_FILTER's, SCORE_BED_DB, EXPORT_LOUDNORM's. */
export const BUS_DEFAULTS = {
  duck: { ratio: DUCK.ratio, attackMs: DUCK.attackMs, releaseMs: DUCK.releaseMs },
  bedDb: SCORE_BED_DB,
  loudness: { lufs: AD_LOUDNESS_TARGET_LUFS, tpDb: -1.5 },
} as const;

/** The bus with each absent key resolved. Pure. */
export const resolvedBus = (bus: MixBus | undefined) => ({ duck: bus?.duck ?? BUS_DEFAULTS.duck, bedDb: bus?.bedDb ?? BUS_DEFAULTS.bedDb, loudness: bus?.loudness ?? BUS_DEFAULTS.loudness });

/** The mix keys a clip carries onto a cut request, only those it sets. Pure. */
export function clipKeys(clip: MixClip | undefined): { gainDb?: number; pan?: number; offsetMs?: number; mute?: boolean; preset?: MixClip["preset"] } {
  if (clip === undefined) return {};
  return { ...(clip.gainDb === undefined ? {} : { gainDb: clip.gainDb }), ...(clip.pan === undefined ? {} : { pan: clip.pan }), ...(clip.offsetMs === undefined ? {} : { offsetMs: clip.offsetMs }), ...(clip.mute === undefined ? {} : { mute: clip.mute }), ...(clip.preset === undefined ? {} : { preset: clip.preset }) };
}

/** A bus with at least one key, or undefined (the absent-value rule: no empty record on a request). */
export const busWithKeys = (bus: MixBus | undefined): MixBus | undefined => (bus === undefined || Object.keys(bus).length === 0 ? undefined : bus);

/**
 * Each line's start, in order, on the next take's opening. One scene carries one line; lines beyond the scenes stack on
 * the last. A line whose leading silence was measured (`silences[i]`) is laid from its first speech, which lands on the
 * opening (layArgs trims the silence); an unmeasured one is laid from its first sample, FALLBACK_LEAD_S in.
 */
export function lineStarts(takes: readonly { readonly durationS: number }[], lines: number, silences: readonly (number | undefined)[] = []): readonly number[] {
  const starts: number[] = [];
  let at = 0;
  for (let i = 0; i < lines; i++) {
    starts.push(Math.round((at + (silences[i] === undefined ? FALLBACK_LEAD_S : 0)) * 1000) / 1000);
    at += takes[Math.min(i, takes.length - 1)]?.durationS ?? 0;
  }
  return starts;
}

/** A measured start nudged by the clip's offset, never before the picture's head. No offset: the start untouched. Pure. */
export const nudged = (startS: number, offsetMs: number | undefined): number => (offsetMs === undefined ? startS : Math.max(0, Math.round((startS + offsetMs / 1000) * 1000) / 1000));

export type LayInput = { readonly video: string; readonly lines: readonly DialogueLine[]; readonly bed?: string; readonly ir?: string; readonly totalS: number; readonly out: string; readonly sfx?: readonly DialogueSfx[]; readonly bus?: MixBus };

/**
 * The ffmpeg lay. With lines: the dialogue mix (lib/cut/dialogueMix.ts) over the picture, no native sound, the bed at
 * SCORE_BED_DB (or the bus's bedDb) ducked under the voice, loudness from pass 1's measure (one pass without it). No
 * lines: the native sound at -5 dB under a bed and the placed effects, the result limited. No shell. Pure.
 */
export function layArgs(input: LayInput, measured?: LoudnormMeasure): readonly string[] {
  if (input.lines.length > 0) return dialogueMixArgs(dialogueInput(input), measured);
  const sfx = (input.sfx ?? []).filter((s) => s.mute !== true);
  const rooms = fxRooms(sfx);
  if (rooms.length > 0 && input.ir === undefined) throw new AppError("internal", "an effect in the room needs the room impulse");
  const irArgs = rooms.length > 0 && input.ir !== undefined ? ["-i", input.ir] : [];
  const inputs = ["-i", input.video, ...(input.bed === undefined ? [] : ["-i", input.bed]), ...irArgs, ...sfx.flatMap((s) => ["-i", s.file])];
  const under = input.bed !== undefined || sfx.length > 0;
  const chain = [`[0:a]aresample=48000,aformat=channel_layouts=stereo,${under ? `volume=${NATIVE_UNDER_DB}dB,` : ""}apad[nat]`];
  const mixed = ["[nat]"];
  if (input.bed !== undefined) {
    chain.push(`[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=${input.bus?.bedDb ?? SCORE_BED_DB}dB[bed]`);
    mixed.push("[bed]");
  }
  if (sfx.length > 0) {
    const irIdx = input.bed === undefined ? 1 : 2;
    if (irArgs.length > 0) chain.push(`[${irIdx}:a]aresample=48000,asplit=${rooms.length}${rooms.join("")}`);
    chain.push(...fxChains(sfx, irIdx + (irArgs.length > 0 ? 1 : 0), input.totalS));
    mixed.push("[fxbus]");
  }
  chain.push(`${mixed.join("")}amix=inputs=${mixed.length}:duration=first:normalize=0,alimiter=limit=0.89[a]`);
  return ["-v", "error", "-y", ...inputs, "-filter_complex", chain.join(";"), "-map", "0:v", "-map", "[a]", "-t", input.totalS.toFixed(3), "-c:v", "copy", "-c:a", "aac", "-b:a", "384k", "-ar", "48000", "-movflags", "+faststart", input.out];
}

function dialogueInput(input: LayInput): Parameters<typeof dialogueMixArgs>[0] {
  if (input.ir === undefined) throw new AppError("internal", "a dialogue lay needs its room impulse");
  const bus = input.bus;
  return {
    video: input.video,
    lines: input.lines,
    ir: input.ir,
    ...(input.bed === undefined ? {} : { bed: { file: input.bed, gainDb: bus?.bedDb ?? SCORE_BED_DB } }),
    totalS: input.totalS,
    out: input.out,
    ...(input.sfx === undefined || input.sfx.length === 0 ? {} : { sfx: input.sfx }),
    ...(bus?.duck === undefined ? {} : { duck: bus.duck }),
    ...(bus?.loudness === undefined ? {} : { loudness: bus.loudness }),
  };
}

/** Pass 1 of a dialogue lay: its loudness measured to null (loudnormMeasured reads the stderr). No shell. Pure. */
export const layMeasureArgs = (input: LayInput): readonly string[] => dialogueMeasureArgs(dialogueInput(input));
