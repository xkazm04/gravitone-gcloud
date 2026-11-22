"use client";

// AN OLDER CUT PLAYS THE FILM IT HAS (the owner, 2026-11-22: "let them play the short cut they have"). A reel the older
// pipeline/reel.mts path cut has no film pair, only its cut's own render - final.mp4, else strip.mp4, else the few
// seconds `shot` drew for a look - served through the same reel file door the film players read. The review's own
// player: ./useLinked.ts with the one face as its clock (no phone beside it, so nothing runs at half speed) and the
// review's transport.
import { useKeys } from "@gt/ui/keymap/dispatch";

import type { OlderCutMedia } from "../_port/types.ts";
import { Transport } from "./Transport.tsx";
import { useLinked } from "./useLinked.ts";
import r from "./review.module.css";

export function OlderCut({ title, media }: { readonly title: string; readonly media: OlderCutMedia }) {
  const { desk, t, duration, playing, toggle, seek, step } = useLinked(0);
  useKeys("reel", { play: () => toggle(), frame: ({ index }) => step(index === 0 ? -1 : 1) });
  return (
    <div className={r.review}>
      <div className={r.cutPlayer} data-kind={media.kind}>
        <figure className={media.cut === "short" ? r.phone : r.desk}>
          <video ref={desk} className={r.video} src={media.src} preload="metadata" playsInline {...(media.poster === undefined ? {} : { poster: media.poster })} aria-label={`${title}, ${media.cut} ${media.kind}`} />
          <figcaption className={r.face}>{`${media.cut} · ${media.kind}`}</figcaption>
        </figure>
      </div>
      <Transport t={t} duration={duration} playing={playing} marks={[]} onToggle={toggle} onSeek={seek} phone={false} />
    </div>
  );
}
