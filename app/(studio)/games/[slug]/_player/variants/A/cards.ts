// THE TITLE CARD'S CHOICES, pure (variant A, CINEMA): a screen's choices as the player meets them under the flags in
// hand - an open one numbered the way the keys take it (1-9, open ones only), a closed one still on the card, locked,
// unnumbered. A player never reads why a door is shut; the owner, with the edit bay open, does (`cond`).
import type { Choice } from "@gt/domain/game";
import { holds, type FlagState } from "@gt/domain/gamePlay";

import { whenText } from "../../../_room/words.ts";

export type CardChoice = {
  readonly id: string;
  readonly label: string;
  readonly locked: boolean;
  /** The key that takes it, open choices only. */
  readonly key?: number;
  /** The gate in the owner's words, when the owner asks for it. */
  readonly cond?: string;
};

export function cardChoices(choices: readonly Choice[], flags: FlagState, owner: boolean): readonly CardChoice[] {
  let n = 0;
  return choices.map((c): CardChoice => {
    const open = c.when === undefined || holds(c.when, flags);
    const cond = owner && c.when !== undefined ? whenText(c.when) : undefined;
    return {
      id: c.id,
      label: c.label,
      locked: !open,
      ...(open ? { key: ++n } : {}),
      ...(cond === undefined ? {} : { cond }),
    };
  });
}
