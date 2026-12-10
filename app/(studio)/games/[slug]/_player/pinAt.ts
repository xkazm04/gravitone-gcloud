// WHERE THE PIN KEY WAS PRESSED (tiger C1), pure but for reading the page: the choice in hand (focused, else under the pointer),
// else the line being told, else the screen; and the walk to it, which is sent only if it plays from the start to the same
// screen with the same flags - a flag turned by hand in the owner's hatch, or a test begun where no play-through stands, is
// no way a player goes, so that pin carries the screen alone.
import type { Game } from "@gt/domain/game";
import { playPicks } from "@gt/domain/gameExplore";
import { hereOf, type FlagState } from "@gt/domain/gamePlay";
import { linesAt, type Play } from "@gt/domain/gameRun";
import { walkOf } from "@gt/domain/gameWalk";

import type { PinAt } from "./PinBar.tsx";

const sameFlags = (a: FlagState, b: FlagState): boolean => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

/** The element with the focus, through any shadow root on the way. */
function focused(): Element | null {
  let now: Element | null = document.activeElement;
  while (now?.shadowRoot?.activeElement != null) now = now.shadowRoot.activeElement;
  return now;
}

/** The choice id in hand inside `box`. */
function choiceIn(box: HTMLElement | null): string | undefined {
  if (box === null) return undefined;
  const f = focused();
  const held = f instanceof HTMLElement && box.contains(f) ? f.closest<HTMLElement>("[data-choice]") : null;
  return (held ?? box.querySelector<HTMLElement>("[data-choice]:hover"))?.dataset["choice"];
}

/** The walk as it would be said, if it replays to where the player stands. */
export function walkTo(game: Game, p: Play): PinAt["walk"] {
  const here = hereOf(p.walk);
  if (here === undefined) return undefined;
  const w = walkOf(p.walk);
  const again = playPicks(game, w.picks, here.screen, w.fails);
  const end = again === undefined ? undefined : hereOf(again.walk);
  if (again?.closed !== undefined || end?.screen !== here.screen || !sameFlags(end.flags, here.flags)) return undefined;
  return { picks: [...w.picks], ...(w.fails === undefined ? {} : { fails: [...w.fails] }) };
}

export function pinAt(game: Game, p: Play, box: HTMLElement | null): PinAt | undefined {
  const here = hereOf(p.walk);
  const screen = game.screens.find((s) => s.id === here?.screen);
  if (here === undefined || screen === undefined) return undefined;
  const choice = choiceIn(box);
  const line = choice === undefined ? linesAt(screen, here)[p.line]?.id : undefined;
  const walk = walkTo(game, p);
  const at = choice !== undefined ? { choiceId: choice } : line !== undefined ? { lineId: line } : {};
  return { focus: screen.id, ...(walk === undefined ? {} : { walk: { ...walk, ...at } }), ...(choice === undefined ? {} : { choice }), ...(line === undefined ? {} : { line }) };
}
