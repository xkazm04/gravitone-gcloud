import type { Assign, Flag, Screen } from "@gt/domain/game";
import type { GameMechanics } from "@gt/domain/gameMechanics";
import type { Step } from "@gt/domain/gamePlay";

import { askChoice, leavingSets } from "./heart.ts";
import type { DateTalk } from "./talk.ts";

// WHAT A HEART TALK LEAVES BEHIND (spark dating-sim WP-D), pure: the talk is held against the step it was had on, so its
// moves ride that step's way on - whichever way on the player takes, after the talk or from the choices it handed over to
// - and its last rows are read on the ending card that follows the ask.

export type Said = { readonly at: Step; readonly roleId: string; readonly talk: DateTalk };

type Here = { readonly step: Step; readonly screen: Pick<Screen, "ask"> };

/** The choice the player's pick takes and the moves riding it: on the ask, the engine's verdict whatever was picked. */
export function leaving(g: { readonly flags: readonly Flag[]; readonly mechanics?: GameMechanics | undefined }, here: Here | undefined, said: Said | undefined, picked: string): readonly [string, (readonly Assign[])?] {
  if (g.mechanics?.heart === undefined || here === undefined) return [picked];
  const ask = here.screen.ask;
  const choice = ask === undefined ? picked : askChoice(ask, here.step.flags);
  const moves = said?.at === here.step ? leavingSets(g.mechanics.heart.values, said.roleId, said.talk.moves) : undefined;
  return moves === undefined ? [choice] : [choice, moves];
}

/** On the ask only the verdict's choice is offered: the player never picks yes or no. */
export function askShown<C extends { readonly id: string }>(g: { readonly mechanics?: GameMechanics | undefined }, here: Here | undefined, choices: readonly C[]): readonly C[] {
  const ask = here?.screen.ask;
  if (g.mechanics?.heart === undefined || ask === undefined || here === undefined) return choices;
  const take = askChoice(ask, here.step.flags);
  return choices.filter((c) => c.id === take);
}
