// WHICH SUNO SONG A LOCAL TAKE IS (the owner, 2026-11-23: a link to open a song in Suno, "backfilled ideally"), pure.
// A take imported from a file (pipeline/import-folder.mts) knows only its title; the Suno library clips
// (./store.ts suno.json) carry a title, their page url and the lyrics box Suno holds. A take is linked to a clip only
// when its title names EXACTLY ONE live clip: Suno keeps every regeneration under the same title (measured
// 2026-11-23: 20 of 29 local takes matched by title, 7 of them to two or more clips), and a guess between versions
// would send a person to the wrong render - unless the take's measured length names one of them (that took the count
// from 14 to 16). An ambiguous or unmatched take is listed for the person, who pastes the link in the Edit modal (or
// hands pipeline/suno-link-backfill.mts a --map).
//
// The plan fills only what is absent: a take's recorded link and structure are never overwritten.

import type { SunoClip } from "@/lib/suno/types";

import type { SoundTake } from "../types.ts";

/** Case, punctuation and a "(1)" duplicate-file suffix do not tell two titles apart. */
export const linkTitleKey = (t: string): string =>
  t
    .toLowerCase()
    .replace(/\s*\(\d+\)\s*$/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** How far a file's measured length may sit from Suno's for one render. */
export const LENGTH_SLACK_S = 1.5;

export type SunoLinkPlan = {
  /** One live clip shares the title: its page, and its lyrics box when the take holds no structure. */
  readonly link: readonly { readonly take: string; readonly title: string; readonly sunoUrl: string; readonly structure?: string }[];
  /** Two or more clips share the title: which one is the person's to say. */
  readonly ambiguous: readonly { readonly take: string; readonly title: string; readonly urls: readonly string[] }[];
  /** No clip shares the title. */
  readonly unmatched: readonly { readonly take: string; readonly title: string }[];
};

export function planSunoLinks(takes: readonly SoundTake[], clips: readonly SunoClip[]): SunoLinkPlan {
  const byTitle = new Map<string, SunoClip[]>();
  for (const c of clips) {
    if (c.archivedAt !== undefined || c.url === "") continue;
    const k = linkTitleKey(c.title);
    if (k === "") continue;
    byTitle.set(k, [...(byTitle.get(k) ?? []), c]);
  }
  const link: { take: string; title: string; sunoUrl: string; structure?: string }[] = [];
  const ambiguous: SunoLinkPlan["ambiguous"][number][] = [];
  const unmatched: SunoLinkPlan["unmatched"][number][] = [];
  for (const t of takes) {
    if (t.kind !== "music" || t.archivedAt !== undefined || (t.sunoUrl ?? "") !== "" || t.provider === "suno") continue;
    const titled = byTitle.get(linkTitleKey(t.title)) ?? [];
    // Versions share a title, rarely a length: a take whose measured length sits within a second and a half of exactly
    // one version is that version (a downloaded mp3 keeps Suno's length).
    const len = t.measured?.durationS ?? t.durationS ?? null;
    const timed = len === null || titled.length < 2 ? [] : titled.filter((c) => c.durationS !== null && Math.abs(c.durationS - len) <= LENGTH_SLACK_S);
    const hits = timed.length === 1 ? timed : titled;
    if (hits.length === 0) unmatched.push({ take: t.id, title: t.title });
    else if (hits.length > 1) ambiguous.push({ take: t.id, title: t.title, urls: hits.map((c) => c.url) });
    else {
      const c = hits[0]!;
      const lyrics = (c.structure ?? c.prompt?.lyrics ?? "").trim();
      link.push({ take: t.id, title: t.title, sunoUrl: c.url, ...((t.structure ?? "") === "" && lyrics !== "" ? { structure: lyrics } : {}) });
    }
  }
  return { link, ambiguous, unmatched };
}
