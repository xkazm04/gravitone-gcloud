"use client";

import { useEffect, useRef } from "react";

// A LINE COMING UP, letter by letter (spark game-engine WP-B2). All of it is laid out from the start and the rest is only unseen,
// so no word jumps to the next line as it is finished. The letters are moved past the React tree: a line redraws sixty times
// a second and nothing else does.

export function Reveal({ text, full, cps, paused }: { readonly text: string; readonly full: boolean; readonly cps: number; readonly paused: boolean }) {
  const seen = useRef<HTMLSpanElement>(null);
  const rest = useRef<HTMLSpanElement>(null);
  const at = useRef({ text: "", n: 0 });
  useEffect(() => {
    if (at.current.text !== text) at.current = { text, n: 0 };
    const draw = (n: number): void => {
      if (seen.current === null || rest.current === null) return;
      // Never half of a letter made of two units.
      const cut = /[\uD800-\uDBFF]/.test(text.charAt(n - 1)) ? n + 1 : n;
      seen.current.textContent = text.slice(0, cut);
      rest.current.textContent = text.slice(cut);
    };
    if (full) return draw(text.length);
    draw(Math.floor(at.current.n));
    if (paused) return;
    let last: number | undefined;
    let id = requestAnimationFrame(function tick(t) {
      at.current.n = Math.min(text.length, at.current.n + ((t - (last ?? t)) / 1000) * cps);
      last = t;
      draw(Math.floor(at.current.n));
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [text, full, cps, paused]);
  return (
    <>
      <span ref={seen} />
      <span ref={rest} style={{ visibility: "hidden" }} />
    </>
  );
}
