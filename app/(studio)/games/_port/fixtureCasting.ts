// A CASTING ROUND OF THE FIXTURE UNIVERSE, literal: the narrator's first round, recorded dry, so its clips are silence and
// say so. One voice kept, one that failed, one still waiting, one designed. /kit draws its specimen from it too, so it
// imports nothing of the server's. No vendor was ever asked for any of these names.
import { NARRATOR } from "@gt/domain/game";
import type { SlateCandidateView, SlateRoundView } from "@gt/domain/voiceSlate";

import type { CastLine, GameCasting } from "@/lib/games/castRead";

const RATE = 3000;
const le = (n: number, bytes: number): string => Array.from({ length: bytes }, (_, i) => String.fromCharCode((n >>> (8 * i)) & 255)).join("");
/** One second of silence, as a file the browser plays. */
const SILENCE = `data:audio/wav;base64,${btoa(`RIFF${le(36 + RATE, 4)}WAVEfmt ${le(16, 4)}${le(1, 2)}${le(1, 2)}${le(RATE, 4)}${le(RATE, 4)}${le(1, 2)}${le(8, 2)}data${le(RATE, 4)}${"\x80".repeat(RATE)}`)}`;

const clips = [0, 1, 2].map((line) => ({ line, url: SILENCE, lufs: -18 }));
const voice = (n: number, name: string, axis: string, why: string, over: Partial<SlateCandidateView> = {}): SlateCandidateView => ({ id: `r1-v${n}`, source: "library", name, axis, why, state: "ready", voices: [{ id: `r1-v${n}`, clips }], ...over });

export const FIXTURE_SLATE: SlateRoundView = {
  slateId: "sl-1",
  n: 1,
  at: "2026-12-07T21:00:00.000Z",
  brief: "The narrator of a coastal mystery: dry, unhurried, never sorry for anyone.",
  speech: { model: "eleven_v4", settings: { stability: 0.45, similarity: 0.8 } },
  lines: [
    { register: "plain", text: "The clock had kept the tide for ninety years. Nobody had asked it how." },
    { register: "dry", text: "[dryly] Amos counted the nights. It was that or say them aloud." },
    { register: "quiet", text: "[quietly] The water was at the second step. Wren did not look down." },
  ],
  candidates: [
    voice(1, "Gideon", "weight", "A low voice that does not hurry.", { voices: [{ id: "r1-v1", clips, mark: { voiceId: "r1-v1", verdict: "keep", words: "best on the dry line" } }] }),
    voice(2, "Jane", "gender", "The same dryness from a woman.", { state: "failed", error: "elevenlabs 404: voice_not_found", voices: [{ id: "r1-v2", clips: [] }] }),
    voice(3, "Cormac", "accent", "An Irish lilt against the flat prose.", { state: "waiting", voices: [{ id: "r1-v3", clips: [] }] }),
    { id: "r1-v4", source: "designed", name: "Designed: age", axis: "age", why: "Older than any library voice.", about: "A man past seventy, an archivist, close to the microphone.", state: "ready", voices: [1, 2, 3].map((p) => ({ id: `r1-v4-p${p}`, clips: [{ url: SILENCE, lufs: -18 }] })) },
  ],
  bill: { candidates: [{ id: "r1-v3", name: "Cormac", characters: 268 }], characters: 268 },
  job: { id: "job:fixture", state: "done", done: 9, total: 9, dry: true },
  creditsUsed: 0,
  creditsRead: "unread",
  unreadCalls: 0,
};

export const fixtureCasting = (roleId: string): GameCasting => ({ rounds: roleId === NARRATOR ? [FIXTURE_SLATE] : [], cast: [] });

export const fixtureCastLines = (): Readonly<Record<string, CastLine>> => ({
  [NARRATOR]: { slateId: "sl-1", n: 1, voices: 4, ready: 2, failed: 1, kept: 1, characters: 268, job: { state: "done", done: 9, total: 9, dry: true }, stamp: "fixture" },
});
