"use client";

// ONE SCREEN AS A PLAYER SEES IT IN A HUD (spark games S3 P0): the picture, and over it the HUD - the speaker's name and
// the subtitle in the panel, or the choices once the lines are done - drawn from a HudStyle (./hud.ts). Shared by the
// player and the Look department, so a HUD previewed over screen X is exactly the HUD played over it. Sizes follow
// the frame's height (container units), so a thumbnail and the full screen read alike.
import type { ReactNode } from "react";

import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import type { HudStyle } from "@gt/domain/gameLook";

import { hudData, hudVars } from "./hud.ts";
import h from "./hud.module.css";

export type HudChoice = { readonly id: string; readonly label: string; readonly locked?: boolean; readonly key?: number };

export type HudFrameProps = {
  readonly hud?: HudStyle | undefined;
  /** The picture's address; absent draws the frame's ground with `absent` named on it. */
  readonly picture?: string | undefined;
  readonly alt: string;
  readonly absent?: string;
  readonly speaker?: string | undefined;
  readonly text?: string | undefined;
  /** Shown in the panel instead of the subtitle. */
  readonly choices?: readonly HudChoice[] | undefined;
  readonly onChoose?: (id: string) => void;
  /** A press on the subtitle panel: the next line. */
  readonly onAdvance?: () => void;
  readonly className?: string;
  /** CSS pixels the picture is drawn at (the blob door sends the variant that covers it). */
  readonly width?: number;
  /** Drawn over the frame, under the panel (an ending's card, a badge). */
  readonly children?: ReactNode;
};

export function HudFrame({ hud, picture, alt, absent, speaker, text, choices, onChoose, onAdvance, className, width = 1280, children }: HudFrameProps) {
  const showChoices = choices !== undefined && choices.length > 0;
  const words = (
    <>
      {speaker !== undefined && <span className={h.speaker}>{speaker}</span>}
      {text !== undefined && <span className={h.text}>{text}</span>}
    </>
  );
  return (
    <div className={`${h.frame}${className === undefined ? "" : ` ${className}`}`} style={hudVars(hud)} {...hudData(hud)}>
      {picture !== undefined ? <Plate src={picture} alt={alt} width={width} className={h.pic} /> : <PlateMissing label={absent ?? alt} className={h.pic} />}
      {picture === undefined && absent !== undefined && <span className={h.absent}>{absent}</span>}
      {children}
      {(showChoices || text !== undefined) && (
        <div className={h.panel}>
          {showChoices ? (
            <ol className={h.choices}>
              {choices.map((c) => (
                <li key={c.id}>
                  <button type="button" className={h.choice} data-locked={c.locked === true ? "" : undefined} disabled={c.locked === true || onChoose === undefined} onClick={() => onChoose?.(c.id)} aria-keyshortcuts={c.key !== undefined && c.key <= 9 ? String(c.key) : undefined}>
                    {c.key !== undefined && <span className={h.key}>{c.key}</span>}
                    {c.label}
                  </button>
                </li>
              ))}
            </ol>
          ) : onAdvance !== undefined ? (
            <button type="button" className={h.words} onClick={onAdvance} aria-label={`${speaker === undefined ? "" : `${speaker}: `}${text ?? ""}. Next line`}>
              {words}
            </button>
          ) : (
            <div className={h.words}>{words}</div>
          )}
        </div>
      )}
    </div>
  );
}
