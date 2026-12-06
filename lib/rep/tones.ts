// TONE SPEECH - a robot's line as pitched tones made in code, one tone a syllable (spark robot-repertory WP2).
//
// WHY THERE IS NO VOICE MODEL HERE: the owner named model-made sound the studio's weakest part. So a caption is
// READ by the eye and only TIMED by the ear: the tones carry who is speaking (the cast member's `voice`), how
// long the line is (one tone a syllable, about nine a second) and how it ends (the last tone falls; a question
// rises). Nothing is random: the contour of a word comes from a hash of the word, so the same text is the same
// bytes on every run and a re-shoot never changes a sketch's sound.
//
// WHY IT IS NOT A MODEM: every pitch is held inside 200-1400 Hz (the band a speaking voice's melody and first
// formants sit in), a square or triangle is built from its partials and rolled off above that band instead of
// being a raw edge, tones are 85 ms inside a 111 ms slot so the gaps read as syllable rhythm, words are
// separated, punctuation pauses, and the first syllable of a word is stressed. Measured in
// tests/next-server/rep-sound.test.ts: the spectral centroid of a spoken line sits inside the band.
//
// Pure: no disk, no ffmpeg, no clock. The WAV header is written here (the layout lib/audio/layers.ts `wavOf`
// writes; not imported, that module drags the audio lane's server code).

import { RepError, type Kit, type Sketch, type ToneWave, type Voice } from "./types.ts";

export const TONE_RATE = 48_000;
/** A syllable's slot: about nine a second. */
export const SYLLABLE_S = 1 / 9;
/** The sounding part of the slot; the rest is the small gap. */
export const TONE_S = 0.085;
const WORD_GAP_S = 0.045;
const COMMA_GAP_S = 0.12;
const STOP_GAP_S = 0.2;
/** Attack and release: 5 ms each, a raised cosine, so no tone starts or stops on a step. */
const EDGE_S = 0.005;
export const TONE_MIN_HZ = 200;
export const TONE_MAX_HZ = 1400;
/** The loudest sample of a spoken sketch. */
export const TONE_PEAK_DB = -9;
/** The last tone of a caption is held longer and glides: down a minor third, or up a major third on a question. */
const LAST_STRETCH = 1.6;
const FALL = 0.84;
const RISE = 1.26;

const VOWELS = /[aeiouy]+/g;
/** Letters and digits of one token, lower-cased, accents folded onto their base letter. */
const bare = (token: string): string =>
  token
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

function wordSyllables(word: string): number {
  return Math.max(1, word.match(VOWELS)?.length ?? 0);
}

/** How many tones a caption gets: a plain vowel-group count per word, at least 1 per word. */
export function syllables(text: string): number {
  let n = 0;
  for (const token of text.split(/\s+/)) {
    const w = bare(token);
    if (w !== "") n += wordSyllables(w);
  }
  return n;
}

/** FNV-1a, 32 bit: the contour's only source of variety. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface Tone {
  /** Seconds from the start of the caption. */
  readonly at: number;
  readonly seconds: number;
  /** Steps of the voice's `stepHz` from its `baseHz`. */
  readonly k: number;
  /** End pitch over start pitch. */
  readonly glide: number;
  readonly level: number;
}

/** A caption as its tones, in caption time. Exported so a gate or a test can read the rhythm without the audio. */
export function tonePlan(text: string): readonly Tone[] {
  const tokens = text.split(/\s+/).filter((t) => bare(t) !== "");
  const question = /\?\W*$/.test(text.trim());
  const tones: Tone[] = [];
  let at = 0;
  tokens.forEach((token, wi) => {
    const w = bare(token);
    const count = wordSyllables(w);
    for (let s = 0; s < count; s++) {
      const h = hash(`${w}:${String(s)}`);
      const last = wi === tokens.length - 1 && s === count - 1;
      tones.push({
        at,
        seconds: last ? TONE_S * LAST_STRETCH : TONE_S,
        k: (h % 5) - 2,
        // Inside a word a tone leans 3% up or down, so a run of syllables is a melody and not a row of beeps.
        glide: last ? (question ? RISE : FALL) : ((h >>> 8) & 1) === 1 ? 1.03 : 0.97,
        level: s === 0 ? 1 : 0.8,
      });
      at += SYLLABLE_S;
    }
    at += /[.!?]\W*$/.test(token) ? STOP_GAP_S : /[,;:–—-]\W*$/.test(token) ? COMMA_GAP_S : WORD_GAP_S;
  });
  return tones;
}

const clampHz = (hz: number): number => Math.min(TONE_MAX_HZ, Math.max(TONE_MIN_HZ, hz));

/** One sample of `wave` at `phase` (radians) for a tone at `hz`: its partials, rolled off above the voice band. */
function sample(wave: ToneWave, phase: number, hz: number): number {
  if (wave === "sine") return Math.sin(phase);
  let x = 0;
  // Odd partials only (a square falls as 1/n, a triangle as 1/n^2 with alternating sign), each weighted by a
  // second-order roll-off at TONE_MAX_HZ and stopped at three times it: the body of the wave, not its edge.
  for (let n = 1; n * hz <= TONE_MAX_HZ * 3; n += 2) {
    const roll = 1 / Math.sqrt(1 + ((n * hz) / TONE_MAX_HZ) ** 4);
    const a = wave === "square" ? 1 / n : (((n - 1) / 2) % 2 === 0 ? 1 : -1) / (n * n);
    x += a * roll * Math.sin(n * phase);
  }
  return x;
}

function render(into: Float64Array, startS: number, tone: Tone, voice: Voice): void {
  const from = Math.round((startS + tone.at) * TONE_RATE);
  const n = Math.round(tone.seconds * TONE_RATE);
  // A tone that would run past the end of the sketch is not started: a cut tone clicks.
  if (from < 0 || from + n > into.length) return;
  const edge = Math.round(EDGE_S * TONE_RATE);
  const f0 = clampHz(voice.baseHz + tone.k * voice.stepHz);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const hz = clampHz(f0 * (1 + (tone.glide - 1) * u));
    phase += (2 * Math.PI * hz) / TONE_RATE;
    const env = i < edge ? 0.5 - 0.5 * Math.cos((Math.PI * i) / edge) : i >= n - edge ? 0.5 - 0.5 * Math.cos((Math.PI * (n - i)) / edge) : 1;
    // The body decays a quarter over the tone: a struck syllable, not a held organ key.
    into[from + i] = (into[from + i] ?? 0) + sample(voice.wave, phase, hz) * env * (1 - 0.25 * u) * tone.level;
  }
}

/** 16-bit mono PCM as a WAV file. */
export function wavMono16(x: Float64Array, gain: number): Buffer {
  const out = Buffer.alloc(44 + x.length * 2);
  out.write("RIFF", 0, "ascii");
  out.writeUInt32LE(36 + x.length * 2, 4);
  out.write("WAVE", 8, "ascii");
  out.write("fmt ", 12, "ascii");
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(TONE_RATE, 24);
  out.writeUInt32LE(TONE_RATE * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36, "ascii");
  out.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, (x[i] ?? 0) * gain)) * 32767), 44 + i * 2);
  return out;
}

/** The whole sketch's tone speech as one 48 kHz mono WAV, `sketch.seconds` long. Same input, same bytes. */
export function toneSpeech(sketch: Sketch, kit: Kit): Buffer {
  if (!Number.isFinite(sketch.seconds) || sketch.seconds <= 0) throw new RepError(`${sketch.id}: a sketch ${String(sketch.seconds)} s long has no sound.`);
  const x = new Float64Array(Math.round(sketch.seconds * TONE_RATE));
  for (const beat of sketch.beats) {
    if (beat.say === undefined || beat.say.trim() === "") continue;
    const who = kit.cast.find((c) => c.id === beat.who);
    if (who === undefined) throw new RepError(`${sketch.id}: the beat at ${String(beat.t)} s is spoken by "${beat.who}", who is not in the kit's cast.`);
    for (const tone of tonePlan(beat.say)) render(x, beat.t, tone, who.voice);
  }
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  // One gain for the whole sketch, so two speakers keep their relative level and the loudest sample is the
  // same in every sketch. A sketch nobody speaks in stays digital silence.
  return wavMono16(x, peak === 0 ? 0 : 10 ** (TONE_PEAK_DB / 20) / peak);
}
