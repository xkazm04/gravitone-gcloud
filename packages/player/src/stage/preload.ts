import type { Screen } from "@gt/domain/game";
import { hereOf, rulesOf, stepsFrom, takenOn, type PlayGame, type PlayScreen } from "@gt/domain/gamePlay";
import { playedTake } from "@gt/domain/gameRoom";
import { linesAt, type Play } from "@gt/domain/gameRun";

// WHAT TO HAVE READY (spark game-engine WP-C): the picture and the first voice behind every way on the player has now - each
// open choice, else the route. A closed choice leads nowhere yet, so nothing behind it is fetched. The lines behind a way
// are read under the flags that way WRITES, so a conditional first line preloads the take that will really be spoken.

/** Flags and mechanics, so a checked choice preloads both its outcomes and a bounded write lands where play lands. */
export type PreloadGame = Pick<PlayGame, "flags" | "mechanics"> & { readonly screens: readonly (PlayScreen & Pick<Screen, "lines" | "image">)[] };
/** Blob shas, each once, in the order of the ways on. */
export type Preload = { readonly pictures: readonly string[]; readonly voices: readonly string[] };

/** The picture a screen shows: the picked variant, else the first drawn, as the room shows it. */
export function pictureOf(s: Pick<Screen, "image">): string | undefined {
  const vs = s.image?.variants ?? [];
  return (vs.find((v) => v.id === s.image?.picked) ?? vs[0])?.blobSha;
}

export function preloadFrom(g: PreloadGame, play: Pick<Play, "walk">): Preload {
  const here = hereOf(play.walk);
  const byId = new Map(g.screens.map((s) => [s.id, s]));
  const pictures = new Set<string>();
  const voices = new Set<string>();
  for (const step of here === undefined ? [] : stepsFrom((id) => byId.get(id), here, takenOn(play.walk), rulesOf(g))) {
    const s = byId.get(step.screen);
    if (s === undefined) continue;
    const picture = pictureOf(s);
    if (picture !== undefined) pictures.add(picture);
    const first = linesAt(s, step).map(playedTake).find((t) => t !== undefined);
    if (first !== undefined) voices.add(first.blobSha);
  }
  return { pictures: [...pictures], voices: [...voices] };
}
