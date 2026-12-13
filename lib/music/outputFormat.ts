// THE ELEVENLABS OUTPUT FORMAT (spark audio-control): the best the seat's tier allows, read once per process.
// STUB - WP4 builds it.

/** The formats this repo asks for, best first. wav_48000 needs Pro; mp3_44100_192 needs Creator. */
export const ELEVEN_FORMATS = ["wav_48000", "mp3_44100_192", "mp3_44100_128"] as const;
export type ElevenFormat = (typeof ELEVEN_FORMATS)[number];

/** A subscription tier as /v1/user/subscription names it (free, starter, creator, pro, scale, business, ...). */
export function outputFormatFor(_tier: string | undefined): ElevenFormat {
  return "mp3_44100_128";
}

export const mimeOfFormat = (f: ElevenFormat): string => (f.startsWith("wav") ? "audio/wav" : "audio/mpeg");

/** The format for this process: the tier read once (cached), today's mp3_44100_128 when it cannot be read. */
export async function processOutputFormat(): Promise<ElevenFormat> {
  return "mp3_44100_128";
}
