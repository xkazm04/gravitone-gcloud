// The ElevenLabs music provider — the import surface for the only files that know the
// vendor's wire format. SERVER ONLY: reads ELEVENLABS_API_KEY, which is never NEXT_PUBLIC_.
//
// Wire facts (docs resolved 2026-08-26, expect drift):
//   POST https://api.elevenlabs.io/v1/music
//   auth: `xi-api-key` header
//   body: { composition_plan | prompt, model_id, output_format }
//   music_v2 composition_plan: { chunks: [{ text, duration_ms,
//     positive_styles, negative_styles, context_adherence }] }
//   chunk duration 3_000..120_000 ms, ≤30 chunks, total 3 s..10 min
//   response: the encoded audio itself (bytes, not JSON)
//
// The adapter lives in five modules, each under the 400-line rule, and every caller
// imports from here:
//   ./elevenClient.ts   the key, the deadline, `vendorFailure`, `vendorFetch`, `readSubscription`
//   ./elevenMeter.ts    THE CHOKEPOINT: `metered` and `BILLED_ON_FAILURE`
//   ./elevenCompose.ts  music: `composeMusic`, `draftPlan`, `composeDetailed`, `toWirePlan`
//   ./elevenSfx.ts      text-to-SFX: `generateSfx`
//   ./elevenSpeech.ts   text-to-speech: `speak`, on its own character ceiling
// None of them imports this file, so the surface and its parts never form a cycle
// (lib/music/log.ts says why that matters for the adapter).

export { isMusicConfigured, MUSIC_KEY_VAR, readSubscription, vendorFetch } from "./elevenClient";
export { BILLED_ON_FAILURE } from "./elevenMeter";
export { composeDetailed, composeMusic, draftPlan, requestedSeconds, toWirePlan } from "./elevenCompose";
export { generateSfx } from "./elevenSfx";
export { speak, ttsCharacters, VOICE_ID_RE, type SpokenLine } from "./elevenSpeech";
