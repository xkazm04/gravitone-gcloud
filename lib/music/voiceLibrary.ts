// THE VOICE LIBRARY'S DOOR (spark game-engine WP-V): ElevenLabs' shared voices, searched. SERVER ONLY, as the rest of
// lib/music: it reaches the vendor through lib/music/elevenlabs.ts `vendorFetch`.
//
//   GET /v1/shared-voices  { voices: [...], has_more }   free; filters as below, page from 0, page_size at most 100
//
// Read 2026-12-08 over 22 searches (289 voices): `rate` 1 and `fiat_rate` null on a voice at the plan's rate, `rate` 2-3
// with a `fiat_rate` on one whose owner asks more; `notice_period` in days; `live_moderation_enabled`; `disable_at_unix`
// when a voice is being withdrawn (none in that sample, so its shape is the documentation's). A shared voice speaks by
// its id on eleven_v4 without being added to the account, so it takes no voice slot (7 of 7 that day).
//
// A row is kept small (@gt/domain/voiceSlate LibraryVoice) and goes through that door: text in it was written by whoever
// shared the voice. It is data for a casting, cut to length, and never an instruction.

import { parseAt } from "@gt/domain/door";
import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import { libraryRefusal, libraryVoiceSchema, type LibraryVoice } from "@gt/domain/voiceSlate";

import { vendorFetch } from "./elevenlabs";
import { MusicError, toAppError } from "./errors";

const ENDPOINT = "https://api.elevenlabs.io/v1/shared-voices";
export const LIBRARY_PAGE_MAX = 100;
const LIBRARY_PAGE = 25;
const ABOUT_MAX = 160;

/** What a search may ask. Every key is the vendor's own filter. */
export type LibraryQuery = {
  readonly search?: string;
  readonly gender?: "male" | "female" | "neutral";
  readonly age?: "young" | "middle_aged" | "old";
  readonly accent?: string;
  readonly language?: string;
  readonly category?: "professional" | "high_quality";
  readonly use_cases?: string;
  readonly descriptives?: string;
  readonly sort?: "trending" | "created_date" | "cloned_by_count" | "usage_character_count_1y";
  /** From 0. */
  readonly page?: number;
  readonly limit?: number;
};

export type LibraryPage = {
  /** The castable voices of the page. */
  readonly voices: readonly LibraryVoice[];
  /** How many of the page were left out: a custom rate, live moderation, or an end date. */
  readonly leftOut: number;
  /** The page to ask for next; absent on the last one. */
  readonly next?: number;
};

const textOf = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/\s+/g, " ").trim();
  return s === "" ? undefined : s.slice(0, max).trim();
};
const countOf = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);

/** One vendor row as it is kept; undefined when it is not a voice this door can read. */
export function libraryVoiceOf(raw: unknown): LibraryVoice | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const v = raw as Readonly<Record<string, unknown>>;
  const ends = v["disable_at_unix"];
  const rate = v["rate"];
  const r = parseAt("library voice", libraryVoiceSchema, {
    voiceId: v["voice_id"],
    name: textOf(v["name"], 120),
    ownerId: textOf(v["public_owner_id"], 128),
    gender: textOf(v["gender"], 60),
    age: textOf(v["age"], 60),
    accent: textOf(v["accent"], 60),
    descriptive: textOf(v["descriptive"], 60),
    useCase: textOf(v["use_case"], 60),
    category: textOf(v["category"], 60),
    language: textOf(v["language"], 60),
    about: textOf(v["description"], ABOUT_MAX),
    noticeDays: countOf(v["notice_period"]),
    uses: countOf(v["cloned_by_count"]),
    // A rate that cannot be read is not the plan's rate.
    customRate: (rate !== undefined && rate !== null && rate !== 1) || (v["fiat_rate"] !== undefined && v["fiat_rate"] !== null) ? true : undefined,
    moderated: v["live_moderation_enabled"] === true ? true : undefined,
    endsAt: typeof ends === "number" && ends > 0 && ends < 1e11 ? new Date(ends * 1000).toISOString() : undefined,
  });
  return r.ok ? r.value : undefined;
}

/** One page of the library. A free read: no character is billed, whatever it answers. */
export async function searchLibrary(q: LibraryQuery): Promise<Result<LibraryPage>> {
  const page = q.page ?? 0;
  const url = new URL(ENDPOINT);
  const limit = Math.min(Math.max(q.limit ?? LIBRARY_PAGE, 1), LIBRARY_PAGE_MAX);
  const { page: _p, limit: _l, ...filters } = q;
  for (const [k, v] of Object.entries({ page_size: String(limit), page: String(page), language: "en", sort: "cloned_by_count", ...filters })) if (v !== undefined) url.searchParams.set(k, v);
  try {
    const json = await vendorFetch(url.toString(), undefined, (res) => res.json() as Promise<{ voices?: unknown; has_more?: unknown }>);
    if (!Array.isArray(json.voices)) return err("unavailable", "voice library: the vendor answered without a list of voices");
    const read = json.voices.map(libraryVoiceOf).filter((v): v is LibraryVoice => v !== undefined);
    const voices = read.filter((v) => libraryRefusal(v) === undefined);
    return ok({ voices, leftOut: json.voices.length - voices.length, ...(json.has_more === true ? { next: page + 1 } : {}) });
  } catch (e) {
    return { ok: false, error: toAppError(e instanceof MusicError ? e : new MusicError("failed", errorMessage(e))) };
  }
}
