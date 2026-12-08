import { advance, choose, startPlay, type Play } from "@gt/domain/gameRun";
import { hereOf } from "@gt/domain/gamePlay";
import { DEFAULT_PREFS, emptyProfile, mergeProfiles, type GameSave, type Profile } from "@gt/domain/gameSave";

import { screenOf, standing, type PlayerGame } from "../game.ts";
import type { MediaResolver } from "../media.ts";
import { atRest, choicesAt, seenAt } from "../state/moves.ts";
import { saveOf } from "../state/slots.ts";
import type { PageInput } from "./pages.ts";

// A GAME AS SOMEONE HALF WAY THROUGH IT HOLDS IT (spark game-engine WP-B3), pure: a few plays of this game's own story, the saves
// left along them and what they saw. The menus are judged on this before anybody has played: in the studio's Look
// department and in the rendered check of a generated stylesheet (pipeline/game-shell.mts). Nothing in it is made up but
// the moments of the saves, and the same game always gives the same plays.

export type Sample = { readonly play?: Play; readonly saves: readonly GameSave[]; readonly profile: Profile };

/** Presses in one play, and scenes before the play that is open stops. */
const PRESSES = 600;
const OPEN_AT = 12;
const READ_MS = 4200;
/** Scenes the gallery holds: enough to run off every page, and no more than a page of previews can draw. */
const SEEN = 24;
/** Slots of the player's own left empty between kept ones, so a page shows both. */
const HAND = ["1", "2", "3", "5", "6", "8"] as const;

/** Every moment of one play; which choice it takes is a count off `turn`, so two plays part. */
function played(g: PlayerGame, turn: number): readonly Play[] {
  const out: Play[] = [];
  let p = startPlay(g);
  while (p !== undefined && out.length < PRESSES) {
    out.push(p);
    const open = choicesAt(g, p).filter((c) => c.locked !== true);
    const pick = open[(p.walk.length * turn + turn) % Math.max(1, open.length)];
    const next: Play = pick === undefined ? advance(g, p) : choose(g, p, pick.id);
    if (next === p || (pick === undefined && atRest(g, p) && atRest(g, next) && next.walk.length === p.walk.length)) break;
    p = next;
  }
  return out;
}

const sceneOf = (p: Play): string => hereOf(p.walk)?.screen ?? "";
/** The moments a scene is first stood on, one each. */
const arrivals = (ps: readonly Play[]): readonly Play[] => ps.filter((p, i) => i === 0 || p.walk.length !== ps[i - 1]?.walk.length);

export function sampleOf(g: PlayerGame): Sample {
  const whole = [played(g, 1), played(g, 2)];
  const third = played(g, 3);
  // The play that is open stands on a line someone says, some way in and before its end.
  const early = third.filter((p) => p.walk.length <= OPEN_AT && standing(g, p)?.line !== undefined && standing(g, p)?.screen.ending === undefined);
  const spoken = early.filter((p) => g.roles.some((r) => r.id === standing(g, p)?.line?.roleId));
  const play = spoken.findLast((p) => p.walk.length > 1) ?? early.findLast((p) => p.walk.length > 1) ?? early.at(-1) ?? third[0];
  if (play === undefined) return { saves: [], profile: emptyProfile(g.slug) };
  const all = [...whole.flat(), ...third.slice(0, third.indexOf(play) + 1)];
  const seen = all.reduce((sum, p) => mergeProfiles(sum, seenAt(g, p)), emptyProfile(g.slug));
  const every = Math.max(1, seen.screens.length / SEEN);
  const profile = { ...seen, screens: seen.screens.filter((_, i) => Math.floor(i / every) !== Math.floor((i - 1) / every)) };

  // Saves spread along the plays, and one on the scene with the longest name: what a menu has to find room for.
  const stood = [...new Map(whole.flatMap(arrivals).map((p) => [sceneOf(p), p])).values()];
  const named = (p: Play): number => screenOf(g, sceneOf(p))?.title.length ?? 0;
  const longest = [...stood].sort((a, b) => named(b) - named(a))[0];
  const rest = stood.filter((p) => p !== longest);
  const spread = HAND.slice(1).flatMap((_, i) => rest[Math.floor(((i + 0.5) * rest.length) / (HAND.length - 1))] ?? []);
  const kept = [...(longest === undefined ? [] : [longest]), ...new Set(spread)];
  const from = Date.parse(g.updatedAt);
  const save = (p: Play, slot: string, back: number): readonly GameSave[] => {
    const s = saveOf(g, p, slot, new Date(from - back * 5_400_000).toISOString(), all.indexOf(p) * READ_MS);
    return s === undefined ? [] : [s];
  };
  const saves = [...save(play, "auto-1", 0), ...save(third[0] ?? play, "quick-1", 1), ...kept.flatMap((p, i) => save(p, HAND[i] ?? "9", kept.length + 1 - i))];
  return { play, saves, profile };
}

/** What every page is drawn from, for a game with this much behind it. */
export const sampleInput = (game: PlayerGame, media: MediaResolver, s: Sample = sampleOf(game)): PageInput => ({ game, media, ...(s.play === undefined ? {} : { play: s.play }), saves: s.saves, unread: [], profile: s.profile, prefs: DEFAULT_PREFS });
