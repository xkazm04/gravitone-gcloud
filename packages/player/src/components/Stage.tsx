"use client";
/* eslint-disable @next/next/no-img-element -- the package runs outside Next, on addresses its host resolved */

import type { LineBeat } from "@gt/domain/gameStaging";
import { lazy, Suspense, useState, type CSSProperties } from "react";

import type { DiceCue } from "../hud/checks.ts";
import type { ScreenCues } from "../stage/cues.ts";
import { STAGE_CSS } from "../stage/stage.css.ts";
import { Shadow } from "./Shadow.tsx";

// THE PICTURE BEING PLAYED (spark game-engine WP-B2): the screen's picture as its cues ask - the way in, the camera, the mood, the
// weather, a line's beat - filling whatever box the play frame gives it. The picture before stays under the new one, so a cut
// never shows a gap while the next one is decoded.

export type StageProps = {
  readonly picture: string | undefined;
  readonly alt: string;
  readonly cues: ScreenCues;
  readonly beat?: LineBeat | undefined;
  /** One more for each arrival, and for each line. */
  readonly arrived: number;
  readonly moved: number;
  readonly paused: boolean;
  /** A checked choice's roll, played once as its screen comes up; `still` throws nothing, it shows the faces. */
  readonly dice?: DiceCue | undefined;
  readonly still?: boolean;
  /** The game's colours and faces, for what the stage draws of its own. */
  readonly skin?: Readonly<Record<string, string>> | undefined;
};

/** The dice load with the first roll: a game with no checks never fetches them. */
const DiceRoll = lazy(() => import("../hud/Dice.tsx").then((m) => ({ default: m.DiceRoll })));

type Shot = { readonly key: number; readonly src: string | undefined };
const SHEETS = [STAGE_CSS];
/** Spread by the golden ratio: even, the same every time, and with no row or column to see. */
const FLAKES = Array.from({ length: 44 }, (_, i): CSSProperties => {
  const r = (k: number): number => (i * 0.61803 * k + k * 0.37) % 1;
  return { "--l": `${(r(1) * 108 - 2).toFixed(1)}%`, "--d": `${(7 + r(2) * 7).toFixed(2)}s`, "--w": `${(-14 * r(3)).toFixed(2)}s`, "--s": (0.6 + r(5) * 0.8).toFixed(2), "--dx": `${(r(7) * 20 - 10).toFixed(1)}cqh`, "--y": `${(r(4) * 100).toFixed(1)}cqh` } as CSSProperties;
});

export function Stage({ picture, alt, cues, beat, arrived, moved, paused, dice, still = false, skin }: StageProps) {
  const [shot, setShot] = useState<{ readonly now: Shot; readonly was?: Shot }>({ now: { key: arrived, src: picture } });
  if (shot.now.key !== arrived || shot.now.src !== picture) setShot({ now: { key: arrived, src: picture }, was: shot.now });
  const { now, was } = shot;
  return (
    <Shadow sheets={SHEETS}>
      <div className="stage" data-paused={paused ? "" : undefined}>
        <div className="beats" key={beat === undefined ? "" : moved} data-beat={beat}>
          {was?.src !== undefined && (
            <div className="shot" key={`${was.key} ${was.src}`} data-was="">
              <img src={was.src} alt="" />
            </div>
          )}
          {now.src !== undefined && (
            <div className="shot" key={`${now.key} ${now.src}`} data-enter={cues.enter} data-motion={cues.motion}>
              <img src={now.src} alt={alt} />
            </div>
          )}
        </div>
        {cues.mood !== "none" && <div className="veil" data-mood={cues.mood} />}
        {cues.weather !== "none" && (
          <div className="weather" data-weather={cues.weather}>
            {FLAKES.map((f, i) => (
              <i key={i} style={f} />
            ))}
          </div>
        )}
        {beat === "flash" && <div key={moved} className="veil" data-beat="flash" />}
        {dice !== undefined && (
          <Suspense fallback={null}>
            <DiceRoll key={dice.key} cue={dice} still={still} skin={skin} />
          </Suspense>
        )}
      </div>
    </Shadow>
  );
}
