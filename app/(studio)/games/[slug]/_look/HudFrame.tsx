"use client";

// ONE SCREEN AS A PLAYER SEES IT IN A HUD (spark games S3 P0): the picture, and over it the HUD - the speaker's name and
// the subtitle in the panel, or the choices once the lines are done - drawn from a HudStyle (./hud.ts). Shared by the
// player and the Look department, so a HUD previewed over screen X is exactly the HUD played over it. Sizes follow
// the frame (container units), so a thumbnail and the full screen read alike.
//
// Two forms, one frame. `landscape` lays the panel over a 16:9 picture where the HUD puts it. `portrait` is a phone's
// re-flow: the picture cropped at the top, the panel under it, the choices a stack of full-width tap targets at the
// foot - the HUD's own faces, colours and shapes, with what portrait cannot keep (a side panel, a row of choices)
// said by the caller, not hidden. A choice may carry its own `cap` (a pad's button) in place of its number, and the
// line panel an `advance` mark (the button or the word that moves the line on).
//
// ORNAMENTS (S3 WP-L3): a HUD's drawn corner, frame and button plate, when their bytes are here (./hud.ts), drawn over
// the parametric HUD and never under its words - the frame a 9-slice inside the panel's padding, the corner piece on
// the panel's four corners, the plate a 9-slice rim round each choice - so neither form's text area shrinks.
import type { ReactNode } from "react";

import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import type { RoomHud } from "../../_port/types.ts";
import { hudData, hudVars, type HudForm } from "./hud.ts";
import h from "./hud.module.css";

export type HudChoice = {
  readonly id: string;
  readonly label: string;
  readonly locked?: boolean;
  /** Its number as the keys take it (1-9). */
  readonly key?: number;
  /** Drawn in place of the number: the control that takes it on this target. */
  readonly cap?: ReactNode;
};

export type HudFrameProps = {
  readonly hud?: RoomHud | undefined;
  readonly form?: HudForm;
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
  /** The mark on the line panel that moves it on (a pad's A, "tap"). */
  readonly advance?: ReactNode;
  readonly className?: string;
  /** CSS pixels the picture is drawn at (the blob door sends the variant that covers it). */
  readonly width?: number;
  /** Drawn over the picture, under the panel (an ending's card). */
  readonly children?: ReactNode;
  /** With no picture: `plain` draws a flat ground in the HUD's own colours instead of the hatched plate - a game with
   *  no screen drawn yet (WP-L4), where a hatched "missing" would read as a fault and a stock image as a lie. */
  readonly ground?: "plain" | undefined;
};

export function HudFrame({ hud, form = "landscape", picture, alt, absent, speaker, text, choices, onChoose, onAdvance, advance, className, width = 1280, children, ground }: HudFrameProps) {
  const showChoices = choices !== undefined && choices.length > 0;
  const words = (
    <>
      {speaker !== undefined && <span className={h.speaker}>{speaker}</span>}
      {text !== undefined && <span className={h.text}>{text}</span>}
      {advance !== undefined && (
        <span className={h.prompt} aria-hidden="true">
          {advance}
        </span>
      )}
    </>
  );
  return (
    <div className={`${h.frame}${className === undefined ? "" : ` ${className}`}`} style={hudVars(hud, form)} {...hudData(hud, form)}>
      <div className={h.pic}>
        {picture !== undefined ? <Plate src={picture} alt={alt} width={width} className={h.img} /> : ground === "plain" ? <div className={h.ground} role="img" aria-label={absent ?? alt} /> : <PlateMissing label={absent ?? alt} className={h.img} />}
        {picture === undefined && absent !== undefined && <span className={h.absent}>{absent}</span>}
        {children !== undefined && <div className={h.over}>{children}</div>}
      </div>
      {(showChoices || text !== undefined) && (
        <div className={h.panel}>
          {hud?.ornamentUrls?.corner !== undefined && (["tl", "tr", "bl", "br"] as const).map((c) => <i key={c} className={h.corner} data-c={c} aria-hidden="true" />)}
          {showChoices ? (
            <ol className={h.choices}>
              {choices.map((c) => (
                <li key={c.id}>
                  <button type="button" className={h.choice} data-locked={c.locked === true ? "" : undefined} disabled={c.locked === true || onChoose === undefined} onClick={() => onChoose?.(c.id)} aria-keyshortcuts={c.key !== undefined && c.key <= 9 ? String(c.key) : undefined}>
                    {c.cap !== undefined ? c.cap : c.key !== undefined && <span className={h.key}>{c.key}</span>}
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
