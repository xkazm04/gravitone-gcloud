"use client";
/* eslint-disable @next/next/no-img-element -- the package runs outside Next, on addresses its host resolved */

import { useLayoutEffect, useRef } from "react";

import type { MediaResolver } from "../media.ts";
import { HUD_MENU, SAY } from "../words.ts";
import type { Face } from "./counters.ts";
import { MeterMark } from "./Meter.tsx";

// THE TRUST PAGE (spark game-mechanics WP-2, idea 3), loaded when it is opened: each role a trust flag is about, its face in
// the pose its standing gives, and its lamps. Back, Escape or a pad's B closes it; the way back holds the focus.

export type TrustPageProps = {
  readonly faces: readonly Face[];
  readonly media: MediaResolver;
  /** The back button's key on this target. */
  readonly cap: string;
  readonly onClose: () => void;
};

export function TrustPage({ faces, media, cap, onClose }: TrustPageProps) {
  const back = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => back.current?.focus({ preventScroll: true }), []);
  return (
    <section className="sheet" role="dialog" aria-modal="true" aria-label={HUD_MENU.trust}>
      <h1>{HUD_MENU.trust}</h1>
      <ul className="faces">
        {faces.map((f) => {
          const src = f.portrait === undefined ? undefined : media(f.portrait, "portrait");
          return (
            <li key={f.roleId} className="face" aria-label={f.meter.name === "" ? f.name : `${f.name}, ${f.meter.name}`}>
              {src === undefined ? <span className="nobody" aria-hidden="true" /> : <img src={src} alt="" draggable={false} />}
              <span className="name" aria-hidden="true">
                {f.name}
              </span>
              <MeterMark m={f.meter} />
            </li>
          );
        })}
      </ul>
      <button ref={back} type="button" className="back" onClick={onClose} aria-label={SAY.back}>
        {cap !== "" && <i aria-hidden="true">{cap}</i>}
        <span>{SAY.back}</span>
      </button>
    </section>
  );
}
