// THE CASTING BOARD'S ARITHMETIC: a round as rows of voices over columns of lines, and where a key goes on it.
//
// A library voice has a clip per line. A designed voice has none: the vendor speaks all the lines in one preview, so its
// row is ONE clip under every column, and it answers for whichever line the board is on. Moving over it keeps that line,
// so the next library voice is heard on the line the one before the preview was.
import type { SlateCandidateView, SlateClip, SlateMark, SlateRoundView, SlateVerdict, SlateVoice } from "@gt/domain/voiceSlate";

/** One voice's row. `preview`: which of its design's previews it is, from 1. */
export type VoiceRow = { readonly candidate: SlateCandidateView; readonly voice: SlateVoice; readonly preview?: number };
/** Where the board is: a voice, and the line it is being compared on. */
export type Spot = { readonly voiceId: string; readonly line: number };
/** One sound the board can make; `key` is the clip's place, since a dry round's clips may all be one file. */
export type Stop = { readonly key: string; readonly voiceId: string; readonly href: string };
export type Run = "line" | "voice";

export const rowsOf = (round: Pick<SlateRoundView, "candidates">): readonly VoiceRow[] =>
  round.candidates.flatMap((candidate) => candidate.voices.map((voice, i): VoiceRow => (candidate.source === "designed" ? { candidate, voice, preview: i + 1 } : { candidate, voice })));

/** The clip that answers for a line: the line's own, or the preview that says them all. */
const clipAt = (v: SlateVoice, line: number): SlateClip | undefined => v.clips.find((c) => c.line === line) ?? v.clips.find((c) => c.line === undefined);

export function stopAt(rows: readonly VoiceRow[], at: Spot): Stop | undefined {
  const row = rows.find((r) => r.voice.id === at.voiceId);
  const clip = row === undefined ? undefined : clipAt(row.voice, at.line);
  return row === undefined || clip === undefined ? undefined : { key: `${at.voiceId}/${clip.line ?? "all"}`, voiceId: at.voiceId, href: clip.url };
}

/** The first voice that can be heard, on the first line. */
export function startOf(rows: readonly VoiceRow[]): Spot | undefined {
  const first = rows.find((r) => r.voice.clips.length > 0);
  return first === undefined ? undefined : { voiceId: first.voice.id, line: 0 };
}

/** The next or previous voice that can be heard on this line, round the ends: a comparison is gone over again. */
export function byVoice(rows: readonly VoiceRow[], at: Spot, step: 1 | -1): Spot {
  const n = rows.length;
  const from = rows.findIndex((r) => r.voice.id === at.voiceId);
  for (let i = 1; i <= n; i += 1) {
    const r = rows[(((from + i * step) % n) + n) % n];
    if (r !== undefined && clipAt(r.voice, at.line) !== undefined) return { voiceId: r.voice.id, line: at.line };
  }
  return at;
}

/** The voice's next or previous line, round the ends. A preview has no second clip to go to. */
export function byLine(rows: readonly VoiceRow[], at: Spot, step: 1 | -1, lines: number): Spot {
  const v = rows.find((r) => r.voice.id === at.voiceId)?.voice;
  for (let i = 1; i < lines; i += 1) {
    const line = (((at.line + i * step) % lines) + lines) % lines;
    if (v?.clips.some((c) => c.line === line) === true) return { voiceId: at.voiceId, line };
  }
  return at;
}

/**
 * Where a run goes when a clip ends, or nowhere at its end. Along a line it compares like with like: the line itself
 * from every library voice, or, started on a preview, the previews.
 */
export function runNext(rows: readonly VoiceRow[], at: Spot, run: Run, lines: number): Spot | undefined {
  const from = rows.findIndex((r) => r.voice.id === at.voiceId);
  const here = rows[from];
  if (here === undefined) return undefined;
  if (run === "voice") {
    for (let line = at.line + 1; line < lines; line += 1) if (here.voice.clips.some((c) => c.line === line)) return { voiceId: at.voiceId, line };
    return undefined;
  }
  const next = rows.slice(from + 1).find((r) => r.candidate.source === here.candidate.source && clipAt(r.voice, at.line) !== undefined);
  return next === undefined ? undefined : { voiceId: next.voice.id, line: at.line };
}

/** Where a run starts: a line's at its first voice, a voice's at its first line. */
export function runStart(rows: readonly VoiceRow[], at: Spot, run: Run): Spot {
  if (run === "voice") return { voiceId: at.voiceId, line: 0 };
  const source = rows.find((r) => r.voice.id === at.voiceId)?.candidate.source;
  const first = rows.find((r) => r.candidate.source === source && clipAt(r.voice, at.line) !== undefined);
  return first === undefined ? at : { voiceId: first.voice.id, line: at.line };
}

/** What to have loaded before the next key: every voice on this line, nearest first, then this voice's other lines. */
export function primed(rows: readonly VoiceRow[], at: Spot, lines: number): readonly Stop[] {
  const from = rows.findIndex((r) => r.voice.id === at.voiceId);
  const spots = [
    ...rows.map((r, i) => ({ voiceId: r.voice.id, line: at.line, far: Math.abs(i - from) })).sort((a, b) => a.far - b.far),
    ...Array.from({ length: lines }, (_, line) => ({ voiceId: at.voiceId, line })),
  ];
  const out = new Map<string, Stop>();
  for (const s of spots) {
    const stop = stopAt(rows, s);
    if (stop !== undefined && !out.has(stop.key)) out.set(stop.key, stop);
  }
  return [...out.values()];
}

/** A mark with its verdict pressed: the same key takes it back, and the words stay. */
export function pressed(voiceId: string, was: SlateMark | undefined, verdict: SlateVerdict): SlateMark {
  return { voiceId, ...(was?.verdict === verdict ? {} : { verdict }), ...(was?.words === undefined ? {} : { words: was.words }) };
}

/** A mark with its words written: empty takes them back, and the verdict stays. */
export function worded(voiceId: string, was: SlateMark | undefined, words: string): SlateMark {
  const said = words.trim();
  return { voiceId, ...(was?.verdict === undefined ? {} : { verdict: was.verdict }), ...(said === "" ? {} : { words: said }) };
}
