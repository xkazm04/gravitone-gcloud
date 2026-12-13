// ElevenLabs text-to-SFX. SERVER ONLY, as the rest of lib/music. Metered through
// ./elevenMeter.ts like music; the output format is the seat's tier's (./outputFormat.ts).

import { readSubscription, vendorFetch } from "./elevenClient";
import { metered } from "./elevenMeter";
import { MusicError } from "./errors";
import { mimeOfFormat, processOutputFormat } from "./outputFormat";
import type { SfxResult } from "./types";

const SFX_ENDPOINT = "https://api.elevenlabs.io/v1/sound-generation";
/** The text-to-SFX model. Named rather than inlined because pricing.ts, the
 *  ledger and the log all key on it — a model id typed twice is a row that
 *  eventually prices the wrong call. */
const SFX_MODEL_ID = "eleven_text_to_sound_v2";

/** Text-to-SFX: envelope-first prompt in, one sound out. The adherence dial
 *  (`prompt_influence`) defaults low vendor-side — tuned for fishing — so
 *  spec-shaped briefs should pass an explicit high value. */
export async function generateSfx(req: {
  text: string;
  durationSeconds?: number;
  promptInfluence?: number;
  loop?: boolean;
}): Promise<SfxResult> {
  if (req.durationSeconds !== undefined && (req.durationSeconds < 0.5 || req.durationSeconds > 30))
    throw new MusicError("bad-request", "SFX duration runs 0.5..30 seconds.");
  if (req.promptInfluence !== undefined && (req.promptInfluence < 0 || req.promptInfluence > 1))
    throw new MusicError("bad-request", "prompt_influence runs 0..1.");
  // An unstated duration lets the vendor pick, so it is metered at the
  // endpoint's 30s ceiling — erring high, the right direction for a guard.
  return metered("sfx", req.durationSeconds ?? 30, SFX_MODEL_ID, () => generateSfxCall(req));
}

async function generateSfxCall(req: {
  text: string;
  durationSeconds?: number;
  promptInfluence?: number;
  loop?: boolean;
}): Promise<SfxResult> {
  // The vendor's default (mp3_44100_128) is left unnamed, so a seat below Creator sends the request it always sent.
  const format = await processOutputFormat("sfx", readSubscription);
  const bytes = await vendorFetch(format === "mp3_44100_128" ? SFX_ENDPOINT : `${SFX_ENDPOINT}?output_format=${format}`, {
    text: req.text,
    model_id: SFX_MODEL_ID,
    ...(req.durationSeconds !== undefined ? { duration_seconds: req.durationSeconds } : {}),
    ...(req.promptInfluence !== undefined ? { prompt_influence: req.promptInfluence } : {}),
    ...(req.loop !== undefined ? { loop: req.loop } : {}),
  }, async (res) => Buffer.from(await res.arrayBuffer()));
  if (bytes.length < 500)
    throw new MusicError("bad-response", `The vendor returned ${bytes.length} bytes — not audio.`);
  return {
    audio: { b64: bytes.toString("base64"), mime: mimeOfFormat(format) },
    requestedSeconds: req.durationSeconds ?? null,
  };
}
