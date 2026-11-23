// THE REMAKE'S FIRST TURN (spark audio-compose-unify WP3b), pure: "Remake with these" on a track's Edit modal arrives
// at `/audio?s=compose&remake=<store>:<id>` (../url.ts), and the studio files ONE ordinary user turn in a new
// conversation saying what to remake, carrying the track's take when it has one - so the outside studio agent
// picks the engine and prices it like any other ask. No new field on the turn: these words and `takeId` are all.
//
// A user turn holds 2000 characters (@gt/domain/audio.studio `text`), and a track's style holds 1000 and its
// structure 5000. What does not fit is cut from the END of the structure first, then of the style, and the cut is
// marked " [cut]" so the agent knows it is reading less than the record - with a take, it can read the rest.
import type { TrackFacts } from "@gt/domain/track";

/** @gt/domain/audio.studio studioTurnSchema `text` max. */
export const TURN_TEXT_MAX = 2000;
export const CUT_MARK = " [cut]";

export type RemakeSeed = { readonly text: string; readonly takeId?: string };

const FROM_WORDS = { cover: "a cover", hunt: "a hunt", suno: "suno.com" } as const;

/** Spark audio-compose-unify S2: the first turn of a thread that continues a take made outside it. */
export function continueSeed(title: string, takeId: string, from: keyof typeof FROM_WORDS): RemakeSeed {
  const t = title.trim().slice(0, 200) || takeId;
  return { text: `Continue with ${t} (from ${FROM_WORDS[from]})`, takeId };
}

function line(f: TrackFacts, style: string | undefined, structure: string | undefined): string {
  const parts: string[] = [];
  if (style !== undefined) parts.push(`style ${style}`);
  if (structure !== undefined) parts.push(`structure ${structure}`);
  const genres = [f.houseGenre, f.releaseGenre].filter((g): g is NonNullable<typeof g> => g !== undefined);
  if (genres.length > 0) parts.push(genres.join(" / "));
  return parts.length === 0 ? `Remake ${f.title}` : `Remake ${f.title} with: ${parts.join(", ")}`;
}

const cut = (v: string, by: number): string => (by + CUT_MARK.length >= v.length ? CUT_MARK.trim() : `${v.slice(0, v.length - by - CUT_MARK.length).trimEnd()}${CUT_MARK}`);

/** The words of the remake's turn, at most TURN_TEXT_MAX. */
export function remakeText(f: TrackFacts, max = TURN_TEXT_MAX): string {
  const full = line(f, f.style, f.structure);
  if (full.length <= max) return full;
  let over = full.length - max;
  let structure = f.structure;
  if (structure !== undefined) {
    const take = Math.min(over, structure.length);
    structure = cut(structure, take);
    over = line(f, f.style, structure).length - max;
  }
  let style = f.style;
  if (over > 0 && style !== undefined) style = cut(style, over);
  return line(f, style, structure).slice(0, max);
}

export function remakeSeed(f: TrackFacts, takeId: string | null): RemakeSeed {
  return { text: remakeText(f), ...(takeId !== null ? { takeId } : {}) };
}
