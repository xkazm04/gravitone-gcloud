// THE PLAYER UNDER A PAD (spark game-engine WP-B2), pure over rectangles and then over the DOM: a direction moves the real focus
// to the nearest thing that way, by where things stand on the glass, so a stylesheet needs no table of neighbours and what is
// drawn is what is steered.

export const DIRS = ["left", "right", "up", "down"] as const;
export type Dir = (typeof DIRS)[number];
export type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };

/** How much a step sideways costs against a step the way asked. */
const ASIDE = 3;
const flat = (d: Dir): boolean => d === "left" || d === "right";
const ahead = (d: Dir): 1 | -1 => (d === "left" || d === "up" ? -1 : 1);

/** The index of the nearest box that way, or undefined at the edge. */
export function nearestThat(dir: Dir, boxes: readonly Box[], at: number): number | undefined {
  const from = boxes[at];
  if (from === undefined) return undefined;
  let best: { readonly i: number; readonly cost: number } | undefined;
  for (const [i, r] of boxes.entries()) {
    if (i === at) continue;
    const dx = r.left + r.width / 2 - from.left - from.width / 2;
    const dy = r.top + r.height / 2 - from.top - from.height / 2;
    const along = (flat(dir) ? dx : dy) * ahead(dir);
    if (along <= 1) continue;
    const gap = flat(dir) ? Math.max(0, r.top - from.top - from.height, from.top - r.top - r.height) : Math.max(0, r.left - from.left - from.width, from.left - r.left - r.width);
    const cost = along + ASIDE * gap + (flat(dir) ? Math.abs(dy) : Math.abs(r.left - from.left)) / ASIDE;
    if (best === undefined || cost < best.cost) best = { i, cost };
  }
  return best?.i;
}

/** Which way a list runs at an item, by where its neighbour stands: the other way is free to change a preference. */
export function runsAcross(boxes: readonly Box[], at: number): boolean {
  const a = boxes[at];
  const b = boxes[at + 1] ?? boxes[at - 1];
  if (a === undefined || b === undefined) return true;
  return Math.abs(a.left + a.width / 2 - b.left - b.width / 2) >= Math.abs(a.top + a.height / 2 - b.top - b.height / 2);
}

/** A direction on a preference: a step of its value (1 or -1), or a move to another item. Along the list a miss goes to
 *  the next in order, so a list that wraps or scrolls is walked to its end. */
export function onPref(dir: Dir, boxes: readonly Box[], at: number): { readonly by: 1 | -1 } | { readonly to: number } {
  const across = runsAcross(boxes, at);
  if (across !== flat(dir)) return { by: dir === "up" || dir === "right" ? 1 : -1 };
  return { to: nearestThat(dir, boxes, at) ?? Math.min(boxes.length - 1, Math.max(0, at + ahead(dir))) };
}

/* ── over the DOM ────────────────────────────────────────────────────────── */

export const boxOf = (el: Element): Box => el.getBoundingClientRect();

/** The focused element as the tree `el` stands in sees it: in a shadow root the document knows only the host. */
export function focusedIn(el: Element): Element | null {
  const root = el.getRootNode();
  return root instanceof Document || root instanceof ShadowRoot ? root.activeElement : null;
}

/** Move the focus among `all`; from none of them, to the first. Answers whether it moved. */
export function moveAmong(all: readonly HTMLElement[], dir: Dir): boolean {
  const first = all[0];
  if (first === undefined) return false;
  const now = focusedIn(first);
  const at = all.findIndex((x) => x === now);
  const to = at < 0 ? first : all[nearestThat(dir, all.map(boxOf), at) ?? -1];
  to?.focus({ preventScroll: true });
  return to !== undefined;
}

/** Bring `el` to the middle of the list that scrolls it, and of nothing else: scrollIntoView would move the page the
 *  player stands in too. */
export function centre(list: HTMLElement, el: HTMLElement, still: boolean): void {
  const [l, e] = [list.getBoundingClientRect(), el.getBoundingClientRect()];
  // The frame may be drawn scaled (a device shell): a scroll offset is in the list's own pixels.
  const k = list.offsetWidth === 0 ? 1 : l.width / list.offsetWidth;
  const left = (e.left + e.width / 2 - l.left - l.width / 2) / k;
  const top = (e.top + e.height / 2 - l.top - l.height / 2) / k;
  if (Math.abs(left) + Math.abs(top) > 1) list.scrollBy({ left, top, behavior: still ? "instant" : "smooth" });
}
