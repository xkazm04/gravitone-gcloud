// THE ELEVENLABS OUTPUT FORMAT (spark audio-control WP4): the best the seat's tier allows, read once per process.
// SERVER ONLY, as the rest of lib/music. Imports nothing from ./elevenlabs: the adapter imports THIS, and the
// subscription read is handed in (`SubscriptionRead`), so the two never form a cycle (lib/music/log.ts says why that
// matters for the adapter).
//
// Wire facts (read 2026-12-13, expect drift). `output_format` is a QUERY parameter on every endpoint below.
//   tts     POST /v1/text-to-speech/{voice_id}  elevenlabs.io/docs/api-reference/text-to-speech/convert
//           accepts wav_48000; mp3_44100_192 needs Creator, pcm/wav at 44.1 kHz need Pro. Body `seed` 0..4294967295.
//   sfx     POST /v1/sound-generation           elevenlabs.io/docs/api-reference/text-to-sound-effects/convert
//           accepts wav_48000, the same tier notes. No `seed`.
//   design  POST /v1/text-to-voice/design       elevenlabs.io/docs/api-reference/text-to-voice/design
//           NO wav (mp3, pcm, opus, ulaw, alaw only), so its best is mp3_44100_192. Body `seed` exists (range unstated).
//   music   POST /v1/music, /v1/music/detailed  elevenlabs.io/docs/api-reference/music/compose , .../compose-detailed
//           NO wav; the page states no tier for its mp3s; `seed` only without `prompt`. The table below gives music the
//           tts mp3 ladder, but elevenlabs.ts does NOT send it: the pages now name output_format a query parameter
//           (default `auto`, mp3_48000_192 for v2 models), while the adapter sends mp3_44100_128 in the body as it
//           always has - asking for the ladder in the query could hand a seat below Creator less than `auto` does.
//           Music waits on one live call that shows which the vendor honours.
//   tier    GET /v1/user/subscription `tier`    elevenlabs.io/docs/api-reference/user/subscription/get
//           the field is a free string; the enum the page does list (pending_change.next_tier) is free, starter, go,
//           creator, pro, growing_business, scale_2024_08_10, grant_tier_*, grant, trial, enterprise.
// The docs name 44.1 kHz WAV as Pro and are silent on 48 kHz; the spark's decision is wav_48000 for Pro and above, and
// it is untested live until the operator's first real call (spark audio-control, Risks).
//
// Output format and seed do not change what a call costs: ElevenLabs bills characters (Director's correction, Wave 1).

import { createHash } from "node:crypto";

import { errorMessage } from "@gt/domain/errors";

import { scrub } from "./log";

/** The formats this repo asks for, best first. wav_48000 needs Pro; mp3_44100_192 needs Creator. */
export const ELEVEN_FORMATS = ["wav_48000", "mp3_44100_192", "mp3_44100_128"] as const;
export type ElevenFormat = (typeof ELEVEN_FORMATS)[number];

/** The endpoints that carry an `output_format`. */
export type ElevenEndpoint = "tts" | "sfx" | "design" | "music";
export type ElevenMime = "audio/wav" | "audio/mpeg";

/** Whether the endpoint's documented `output_format` list holds wav_48000 (the URLs are in the header). */
const TAKES_WAV: Readonly<Record<ElevenEndpoint, boolean>> = { tts: true, sfx: true, design: false, music: false };

/** Pro and every plan above it, as the subscription names them; a dated variant (scale_2024_08_10) is its plan. */
const PRO_AND_ABOVE: readonly string[] = ["pro", "growing_business", "business", "scale", "enterprise"];
const CREATOR = "creator";

const isPlan = (tier: string, plan: string): boolean => tier === plan || tier.startsWith(`${plan}_`);

/** The format for one endpoint on one tier: today's mp3_44100_128 for any tier not named above. */
export function outputFormatFor(tier: string | undefined, endpoint: ElevenEndpoint): ElevenFormat {
  const t = tier?.trim().toLowerCase() ?? "";
  const pro = PRO_AND_ABOVE.some((p) => isPlan(t, p));
  if (pro && TAKES_WAV[endpoint]) return "wav_48000";
  if (pro || isPlan(t, CREATOR)) return "mp3_44100_192";
  return "mp3_44100_128";
}

export const mimeOfFormat = (f: ElevenFormat): ElevenMime => (f.startsWith("wav") ? "audio/wav" : "audio/mpeg");
export const extOfFormat = (f: ElevenFormat): ".wav" | ".mp3" => (f.startsWith("wav") ? ".wav" : ".mp3");

/* ── The tier, once per process ───────────────────────────────────────────── */

/** GET /v1/user/subscription's parsed body. lib/music/elevenlabs.ts `readSubscription` in production; a test's fake. */
export type SubscriptionRead = () => Promise<unknown>;
/** The tier as read, or why it was not: the failure is kept for its log line and for a caller that asks. */
export type TierReading = { readonly tier: string } | { readonly failure: string };

let held: Promise<TierReading> | undefined;
let reads = 0;

function tierIn(json: unknown): TierReading {
  const t = typeof json === "object" && json !== null ? (json as { tier?: unknown }).tier : undefined;
  return typeof t === "string" && t.trim() !== "" ? { tier: t.trim() } : { failure: "the subscription named no tier" };
}

/** The tier, read on the first call and held for the life of the process, a failure included: one read, ever. */
export function readTier(read: SubscriptionRead): Promise<TierReading> {
  if (held !== undefined) return held;
  reads += 1;
  held = read()
    .then(tierIn, (e: unknown): TierReading => ({ failure: `the subscription could not be read: ${errorMessage(e)}` }))
    .then((r) => {
      if ("failure" in r) console.error(`[music] format tier=unread fallback=mp3_44100_128 msg="${scrub(r.failure).replace(/\s+/g, " ").slice(0, 300)}"`);
      return r;
    });
  return held;
}

/** The format this process sends to `endpoint`: the tier read once (cached), mp3_44100_128 when it cannot be read. */
export async function processOutputFormat(endpoint: ElevenEndpoint, read: SubscriptionRead): Promise<ElevenFormat> {
  const r = await readTier(read);
  return outputFormatFor("tier" in r ? r.tier : undefined, endpoint);
}

/** How many times this process has read the subscription for its tier (0 or 1). */
export const tierReads = (): number => reads;

/** Tests only: forget the held tier, so the next call reads again. */
export function __resetOutputFormat(): void {
  held = undefined;
  reads = 0;
}

/* ── The seed ─────────────────────────────────────────────────────────────── */

/** A pinned speech seed: the first 4 bytes of sha256(voiceId + "\n" + text) as an unsigned int, inside 0..4294967295. */
export const speechSeed = (voiceId: string, text: string): number => createHash("sha256").update(`${voiceId}\n${text}`).digest().readUInt32BE(0);

/* ── A take's length from its bytes ───────────────────────────────────────── */

/** WAV seconds from its RIFF header: the `data` chunk over the `fmt ` byte rate; undefined when the header is not one. */
function wavSeconds(b: Uint8Array): number | undefined {
  if (b.byteLength < 44) return undefined;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (at: number): string => String.fromCharCode(b[at] ?? 0, b[at + 1] ?? 0, b[at + 2] ?? 0, b[at + 3] ?? 0);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return undefined;
  let byteRate: number | undefined;
  for (let at = 12; at + 8 <= b.byteLength; ) {
    const size = v.getUint32(at + 4, true);
    if (tag(at) === "fmt " && at + 16 <= b.byteLength) byteRate = v.getUint32(at + 16, true);
    if (tag(at) === "data") {
      // A streamed WAV may state 0 or 0xFFFFFFFF here: what follows the header is the data either way.
      const data = Math.min(size === 0 ? Infinity : size, b.byteLength - at - 8);
      return byteRate !== undefined && byteRate > 0 ? data / byteRate : undefined;
    }
    at += 8 + size + (size % 2);
  }
  return undefined;
}

/**
 * A take's length from its size, for a take the sidecar did not measure. A WAV reads its header; an MP3 is constant
 * bit rate at the format's kbit/s (16,000 bytes a second at 128, 24,000 at 192), mp3_44100_128 when no format is known.
 */
export function secondsOfTake(bytes: Uint8Array, mime: string, format?: ElevenFormat): number {
  const wav = mime === "audio/wav" ? wavSeconds(bytes) : undefined;
  if (wav !== undefined) return wav;
  if (mime === "audio/wav") return bytes.byteLength / 96_000; // wav_48000: mono 16-bit, a header that did not parse
  const kbps = format === undefined || format.startsWith("wav") ? 128 : Number(format.split("_")[2]);
  return bytes.byteLength / (kbps * 125);
}
