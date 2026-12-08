import { z } from "zod";

// WHAT A CAST VOICE IS (spark game-engine WP-V): the facts beside a vendor voice id, on a game's role, a game's narrator
// and a production role's cast. A stored voice id looks durable and is not enough: the same id on another speech engine
// is another performance (registry voice-asset-model-generation-binding). So the engine and the settings the owner chose
// the voice on are written with it, and every later line is spoken with them.
//
// NO FACTS = cast before this, which was one kind of cast: a designed voice read on eleven_v3 with the vendor's own
// settings. It stays on that engine. Moving it to a newer one is a re-cast, never a default that changed underneath.

export const SPEECH_V3 = "eleven_v3";
export const SPEECH_V4 = "eleven_v4";
/** The speech engine a library voice auditions and is cast on. */
export const CAST_MODEL = SPEECH_V4;

export type VoiceSettings = { readonly stability: number; readonly similarity: number };
/** The settings an audition reads with, and so the ones its cast keeps. v4 takes these two and no others. */
export const CAST_SETTINGS: VoiceSettings = { stability: 0.45, similarity: 0.8 };

export type VoiceFacts = {
  readonly source: "library" | "designed";
  readonly name: string;
  /** The speech engine the voice was chosen on. */
  readonly model: string;
  /** Library: the public id of the account that shares it. */
  readonly ownerId?: string;
  /** Library: the days between its owner withdrawing it and it going silent. */
  readonly noticeDays?: number;
  readonly settings?: VoiceSettings;
};

const share = z.number().min(0).max(1);
export const voiceSettingsSchema = z.strictObject({ stability: share, similarity: share });
export const voiceFactsSchema = z.strictObject({
  source: z.enum(["library", "designed"]),
  name: z.string().trim().min(1).max(120),
  model: z.string().regex(/^[a-z0-9_]{3,64}$/),
  ownerId: z.string().min(1).max(128).optional(),
  noticeDays: z.number().int().min(0).max(36_500).optional(),
  settings: voiceSettingsSchema.optional(),
});

/** What a line is spoken with. No settings = the vendor's own for that voice. */
export type Speech = { readonly voiceId: string; readonly model: string; readonly settings?: VoiceSettings };

/** A cast as the speech door takes it: its own engine and settings, and eleven_v3 for a cast that names none. */
export function speechOf(cast: { readonly voiceId: string; readonly voice?: VoiceFacts }): Speech {
  const v = cast.voice;
  return { voiceId: cast.voiceId, model: v?.model ?? SPEECH_V3, ...(v?.settings === undefined ? {} : { settings: v.settings }) };
}

/** The facts a designed voice is cast with. It speaks on v3, the generation it was designed and heard on; the vendor's
 *  documentation says a designed voice may do less well on v4 (read 2026-12-08). No settings: v3 is left its own. */
export const designedFacts = (name: string): VoiceFacts => ({ source: "designed", name, model: SPEECH_V3 });
