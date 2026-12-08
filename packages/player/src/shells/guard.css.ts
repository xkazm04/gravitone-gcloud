import { BASE_CSS } from "./base.css.ts";

// THE SHEETS' ORDER, AND WHAT A GAME'S CANNOT UNDO (spark game-engine WP-B2). The plain sheet is in a layer, so anything an
// unlayered game sheet says goes over it, whatever the selectors weigh. The guard is in the FIRST layer and all !important:
// important rules count the other way round, so it goes over a game's own !important.
//
// It holds that motion off is off - everything goes straight to its end, where a sheet may have put what is read - and that
// what takes the focus is there to see and to press. CSS cannot say "any display but none", so the player looks
// (./keep.ts) and marks an element the sheet took away.

const ORDER_CSS = "@layer guard, base;";

const GUARD_CSS = `@layer guard {
  .press, .cues button, .step { visibility: visible !important; pointer-events: auto !important }
  .shell, .items, .item, .press, .cues, .cues button { content-visibility: visible !important }
  [data-kept] { display: block !important }
  .shell[data-still], .shell[data-still] *, .shell[data-still] *::before, .shell[data-still] *::after {
    animation-duration: .001s !important; animation-delay: 0s !important; animation-iteration-count: 1 !important;
    transition-duration: 0s !important; transition-delay: 0s !important; scroll-behavior: auto !important
  }
}`;

/** Every sheet a page wears, in order; `sheet` is the game's own, through @gt/domain/gameShell.css already. */
export const shellSheets = (sheet: string | undefined): readonly string[] => [ORDER_CSS, BASE_CSS, ...(sheet === undefined ? [] : [sheet]), GUARD_CSS];
