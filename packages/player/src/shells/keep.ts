/** What takes the focus, and what it stands in. */
const HELD = ".shell, .items, .item, .press, .cues, .cues button";

/** Mark what the game's sheet took out of the page, for ./guard.css.ts to put back. From the outside in: an element inside
 *  one that is gone still says its own display. */
export function keepPressable(root: ParentNode): number {
  let n = 0;
  for (const el of root.querySelectorAll<HTMLElement>(HELD)) {
    el.removeAttribute("data-kept");
    if (el.matches(".cues:empty") || getComputedStyle(el).display !== "none") continue;
    el.setAttribute("data-kept", "");
    n += 1;
  }
  return n;
}
