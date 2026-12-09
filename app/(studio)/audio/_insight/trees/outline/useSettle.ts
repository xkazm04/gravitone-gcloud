"use client";

// THE RE-PLACE, SEEN - a FLIP settle over the outline's rows. Every layout records each row's
// offset; when the placement itself changed (a score, a match, a new tree - not a fold or a
// filter), a row whose offset moved is drawn from where it was and eased to where it is now, so
// a branch that a score lifted is seen to rise rather than blink into place. Reduced motion: none.
import { useLayoutEffect, useRef, type RefObject } from "react";

const SETTLE_MS = 320;
const EASE = "cubic-bezier(.22,1,.36,1)";

export function useSettle(box: RefObject<HTMLElement | null>, placement: unknown): void {
  const tops = useRef(new Map<string, number>());
  const last = useRef(placement);
  useLayoutEffect(() => {
    const root = box.current;
    if (root === null) return;
    const moved = last.current !== placement;
    last.current = placement;
    const calm = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, number>();
    for (const el of root.querySelectorAll<HTMLElement>("[data-row]")) {
      const id = el.dataset["row"] ?? "";
      const top = el.offsetTop;
      next.set(id, top);
      const was = tops.current.get(id);
      if (!moved || calm || was === undefined || was === top || typeof el.animate !== "function") continue;
      el.animate([{ transform: `translateY(${was - top}px)` }, { transform: "none" }], { duration: SETTLE_MS, easing: EASE });
    }
    tops.current = next;
  });
}
