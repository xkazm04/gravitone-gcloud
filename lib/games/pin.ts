import "server-only";

import type { Actor } from "@gt/domain/event";
import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { GameSay, SayWalk } from "@gt/domain/game.schema";
import { revByActor } from "@gt/domain/gameRevision";
import { playPicks } from "@gt/domain/gameExplore";
import { hereOf } from "@gt/domain/gamePlay";
import { pinExpect } from "@gt/domain/gameWalk";
import type { Store } from "@gt/kernel/store";

import { appendGameSay } from "./relay.ts";
import { keepWalk } from "./staging.ts";

// A PIN FROM PLAY (tiger C1, pool P02 + P11): the owner pressed the pin key on a choice, a line or the screen and wrote a few
// words. Two things happen, in this order. The say goes to the agent with the walk to that spot (./relay.ts), so the agent
// replays the owner's own flags instead of guessing them from a screen id. And the walk is kept as a pin (./staging.ts
// keepWalk): a saved walk that fails until the story is fixed, and guards it afterwards.
//
// A walk that does not reach the screen on the game as it is now (a flag turned by hand in the owner's hatch, a test begun
// on flags no play-through holds) is no way a player goes: the say then carries the screen alone, as before pins, and
// nothing is kept. The keep's own refusal (the game keeps the most walks it may, the same pin kept already) leaves the say
// sent; it comes back as `keepRefused`, verbatim.

/** `walk` absent: the player stood where no play-through stands (flags turned by hand), and the say carries the screen alone. */
export type PinInput = { readonly slug: string; readonly text: string; readonly focus: string; readonly walk?: SayWalk | undefined };
export type PinDone = { readonly say: GameSay; readonly kept?: string; readonly keepRefused?: string };

/** A pin's name in the Checks list: where it stands and what was pressed there. */
export const pinName = (focus: string, walk: SayWalk): string => `pin ${focus}${walk.choiceId !== undefined ? ` · ${walk.choiceId}` : walk.lineId !== undefined ? ` · ${walk.lineId}` : ""}`;

/** Whether the walk plays from the start to `focus` on this game. */
export function reaches(g: Game, focus: string, walk: SayWalk): boolean {
  const played = playPicks(g, walk.picks, focus, walk.fails);
  return played !== undefined && played.closed === undefined && hereOf(played.walk)?.screen === focus;
}

/** The say with its walk, then the pin kept. `game` is the game as it is now; `keep: false` (the fixture side) keeps nothing. */
export async function pinFromPlay(store: Store, game: Game, i: PinInput, actor: Actor, o: { readonly keep?: boolean } = {}): Promise<Result<PinDone>> {
  const walk = i.walk !== undefined && reaches(game, i.focus, i.walk) ? i.walk : undefined;
  const say = appendGameSay(store, { slug: i.slug, text: i.text, focus: i.focus, ...(walk === undefined ? {} : { walk }) }, actor);
  if (!say.ok) return say;
  if (walk === undefined || o.keep === false) return ok({ say: say.value });
  const kept = await keepWalk(i.slug, { name: pinName(i.focus, walk), picks: walk.picks, screenId: i.focus, note: i.text, expect: pinExpect(game, i.focus, walk), ...(walk.fails === undefined ? {} : { fails: walk.fails }) }, { by: revByActor(actor, "pin") });
  return ok({ say: say.value, ...(kept.ok ? { kept: kept.value.id } : { keepRefused: kept.error.message }) });
}
