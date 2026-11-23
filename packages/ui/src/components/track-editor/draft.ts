// THE EDIT MODAL'S DRAFT (spark audio-compose-unify WP3b), pure: the fields as the person holds them, the patch a
// save sends (only what changed; a field emptied clears its fact), and the one reason a draft cannot be sent yet.
// The limits are @gt/domain/track's TRACK_LIMITS, the same numbers the door at lib/sound/trackFacts.ts holds, so
// a draft the modal sends is never refused for a length the modal could have said.

import type { Genre } from "@gt/domain/release";
import { SUNO_URL, TRACK_LIMITS, type TrackFacts, type TrackFactsPatch } from "@gt/domain/track";

/** The house-genre choice that opens the free-text field. Not a genre a person can type (a NUL leads it). */
export const NEW_GENRE = "\u0000new";
/** No house genre / no release genre. */
export const NO_GENRE = "";

export type TrackDraft = {
  readonly title: string;
  /** A known house genre, NEW_GENRE, or NO_GENRE. */
  readonly house: string;
  /** The free text when `house` is NEW_GENRE. */
  readonly freshHouse: string;
  /** One of GENRES, or NO_GENRE. */
  readonly release: string;
  readonly style: string;
  readonly structure: string;
  /** The song's suno.com link; held fixed (never patched) when it is a clip's own (`TrackFacts.sunoUrlFixed`). */
  readonly sunoUrl: string;
};

export function draftOf(f: TrackFacts): TrackDraft {
  return { title: f.title, house: f.houseGenre ?? NO_GENRE, freshHouse: "", release: f.releaseGenre ?? NO_GENRE, style: f.style ?? "", structure: f.structure ?? "", sunoUrl: f.sunoUrl ?? "" };
}

/** The house-genre choices: every known one, the track's own when it is not among them, then a new one. */
export function houseOptions(known: readonly string[], own: string | undefined): readonly { readonly value: string; readonly label: string }[] {
  const names = own !== undefined && !known.includes(own) ? [...known, own].sort((a, b) => a.localeCompare(b)) : known;
  return [{ value: NO_GENRE, label: "no house genre" }, ...names.map((g) => ({ value: g, label: g })), { value: NEW_GENRE, label: "new genre" }];
}

const houseOf = (d: TrackDraft): string => (d.house === NEW_GENRE ? d.freshHouse.trim() : d.house);

/** Why the draft cannot be sent, in the field's own terms; null when it can. */
export function draftProblem(d: TrackDraft): string | null {
  const title = d.title.trim();
  if (title === "") return "title is empty";
  if (title.length > TRACK_LIMITS.title) return `title is over ${TRACK_LIMITS.title} characters`;
  if (d.house === NEW_GENRE) {
    const g = d.freshHouse.trim();
    if (g.length < TRACK_LIMITS.houseGenreMin) return "new genre is empty";
    if (g.length > TRACK_LIMITS.houseGenreMax) return `new genre is over ${TRACK_LIMITS.houseGenreMax} characters`;
  }
  if (d.style.trim().length > TRACK_LIMITS.style) return `style is over ${TRACK_LIMITS.style} characters`;
  if (d.structure.trim().length > TRACK_LIMITS.structure) return `structure is over ${TRACK_LIMITS.structure} characters`;
  const url = d.sunoUrl.trim();
  if (url !== "" && (url.length > TRACK_LIMITS.sunoUrl || !SUNO_URL.test(url))) return "suno link is not https://suno.com/song/<id> or https://suno.com/s/<id>";
  return null;
}

type Patch = { -readonly [K in keyof TrackFactsPatch]: TrackFactsPatch[K] };

/** Only what the draft changed; an emptied field is null (cleared). An empty patch means nothing to save. */
export function patchOf(f: TrackFacts, d: TrackDraft): TrackFactsPatch {
  const out: Patch = {};
  const title = d.title.trim();
  if (title !== f.title) out.title = title;
  const text = (now: string, was: string | undefined): string | null | undefined => {
    const t = now.trim();
    if (t === (was ?? "")) return undefined;
    return t === "" ? null : t;
  };
  const style = text(d.style, f.style);
  if (style !== undefined) out.style = style;
  const structure = text(d.structure, f.structure);
  if (structure !== undefined) out.structure = structure;
  const house = text(houseOf(d), f.houseGenre);
  if (house !== undefined) out.houseGenre = house;
  if (f.sunoUrlFixed !== true) {
    const url = text(d.sunoUrl, f.sunoUrl);
    if (url !== undefined) out.sunoUrl = url;
  }
  if (d.release !== (f.releaseGenre ?? NO_GENRE)) out.releaseGenre = d.release === NO_GENRE ? null : (d.release as Genre);
  return out;
}

export const isEmptyPatch = (p: TrackFactsPatch): boolean => Object.keys(p).length === 0;
