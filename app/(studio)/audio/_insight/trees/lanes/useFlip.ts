"use client";

// THE SETTLE - a score that moves a track (a branch overtakes its sibling, a song overtakes
// another lane) slides it from where it was to where it now is (FLIP: first, last, invert, play).
// Every element carrying `data-flip` is measured after each re-place; one that moved is played
// back from its old box. Under prefers-reduced-motion nothing slides: the new place is drawn at once.
import { useLayoutEffect, useRef, type RefObject } from "react";

/** --dur (tokens.css), in ms: the Web Animations API takes a number, not a custom property. */
const SETTLE_MS = 300;
const EASE = "cubic-bezier(.22,1,.36,1)";

export function useFlip(root: RefObject<HTMLElement | null>, deps: readonly unknown[]): void {
  const last = useRef(new Map<string, { left: number; top: number }>());
  useLayoutEffect(() => {
    const el = root.current;
    if (el === null) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Boxes are kept against the desk's own corner, so a page scrolled between two re-places
    // does not read as every track having moved.
    const o = el.getBoundingClientRect();
    const next = new Map<string, { left: number; top: number }>();
    for (const n of el.querySelectorAll<HTMLElement>("[data-flip]")) {
      const id = n.dataset["flip"] ?? "";
      const r = n.getBoundingClientRect();
      const box = { left: r.left - o.left, top: r.top - o.top };
      next.set(id, box);
      const was = last.current.get(id);
      if (calm || was === undefined) continue;
      const dx = was.left - box.left;
      const dy = was.top - box.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: SETTLE_MS, easing: EASE });
    }
    last.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller names what re-places
  }, deps);
}
