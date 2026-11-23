"use client";

// ONE SCREEN AS A FILM FRAME (variant A, CINEMA): the picture cropped to scope inside a 16:9 black screen, the
// subtitle in the lower letterbox band (the upper one for a HUD that sits at the top), the choices as a lower-third
// title card over the picture once the lines are done, and whatever the caller lays over the picture (an end card).
// Every face, colour, size and shape is the HUD's own, carried in as inline custom properties by ../../../_look/hud.ts;
// the module holds a token default for each. Sizes are hundredths of the screen's height, so the Look department's
// thumbnails and the player's full frame are the same frame - a HUD graded there is the HUD played here.
//
// A new screen is a cut: the scope re-mounts on `cut` and comes up from black once, briefly. A new line rises once.
// Nothing loops; reduced motion and `still` (a thumbnail) draw the end state.
import type { ReactNode } from "react";

import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import type { HudStyle } from "@gt/domain/gameLook";

import { hudData, hudVars } from "../../../_look/hud.ts";
import type { CardChoice } from "./cards.ts";
import f from "./letterbox.module.css";

export type LetterboxProps = {
  readonly hud?: HudStyle | undefined;
  readonly picture?: string | undefined;
  readonly alt: string;
  /** Named on the black when the picture is not here: "not drawn", or where it was drawn. */
  readonly absent: string;
  /** The screen's id: a new one is a cut. */
  readonly cut: string;
  /** The title card's eyebrow: where this happens. */
  readonly place?: string | undefined;
  readonly speaker?: string | undefined;
  readonly text?: string | undefined;
  /** The line's id: a new one rises in. */
  readonly lineKey?: string | undefined;
  readonly choices?: readonly CardChoice[] | undefined;
  readonly onChoose?: ((id: string) => void) | undefined;
  /** A press on the subtitle: the next line. */
  readonly onAdvance?: (() => void) | undefined;
  /** Laid over the picture, under the band (an end card). */
  readonly over?: ReactNode;
  /** A thumbnail: no entrance. */
  readonly still?: boolean;
  /** Drawn, not played: nothing in the frame is pressable (it may sit inside the caller's own button). */
  readonly inert?: boolean;
  readonly width?: number;
  readonly className?: string | undefined;
};

function Subtitle({ speaker, text, lineKey, onAdvance }: Pick<LetterboxProps, "speaker" | "text" | "lineKey" | "onAdvance">) {
  const words = (
    <span key={lineKey} className={f.words}>
      {speaker !== undefined && <span className={f.speaker}>{speaker}</span>}
      <span className={f.text}>{text}</span>
    </span>
  );
  return onAdvance === undefined ? (
    <div className={f.sub}>{words}</div>
  ) : (
    <button type="button" className={f.sub} onClick={onAdvance} aria-label={`${speaker === undefined ? "" : `${speaker}: `}${text ?? ""}. Next line`}>
      {words}
    </button>
  );
}

function TitleCard({
  place,
  choices,
  onChoose,
  inert,
}: {
  readonly place?: string | undefined;
  readonly choices: readonly CardChoice[];
  readonly onChoose?: ((id: string) => void) | undefined;
  readonly inert: boolean;
}) {
  return (
    <div className={f.card}>
      {place !== undefined && <span className={f.eyebrow}>{place}</span>}
      <ol className={f.choices}>
        {choices.map((c) => {
          const face = (
            <>
              <span className={f.key} aria-hidden="true">
                {c.key ?? "—"}
              </span>
              <span className={f.label}>{c.label}</span>
              {c.cond !== undefined && <span className={f.cond}>{c.cond}</span>}
            </>
          );
          return (
            <li key={c.id}>
              {inert ? (
                <span className={f.choice} data-locked={c.locked ? "" : undefined}>
                  {face}
                </span>
              ) : (
                <button
                  type="button"
                  className={f.choice}
                  data-locked={c.locked ? "" : undefined}
                  disabled={c.locked || onChoose === undefined}
                  onClick={() => onChoose?.(c.id)}
                  aria-keyshortcuts={c.key !== undefined && c.key <= 9 ? String(c.key) : undefined}
                  aria-label={c.locked ? `${c.label}, locked${c.cond === undefined ? "" : `: ${c.cond}`}` : undefined}
                >
                  {face}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function Letterbox(p: LetterboxProps) {
  const still = p.still === true;
  const inert = p.inert === true;
  const card = p.choices !== undefined && p.choices.length > 0;
  return (
    <div
      className={`${f.screen}${p.className === undefined ? "" : ` ${p.className}`}`}
      style={hudVars(p.hud)}
      {...hudData(p.hud)}
      data-still={still ? "" : undefined}
      data-inert={inert ? "" : undefined}
    >
      <div key={p.cut} className={f.scope}>
        {p.picture !== undefined ? <Plate src={p.picture} alt={p.alt} width={p.width} lazy={still} className={f.pic} /> : <PlateMissing label={p.absent} className={f.pic} />}
        {p.picture === undefined && <span className={f.absent}>{p.absent}</span>}
        {p.over}
      </div>
      {card && <TitleCard key={`${p.cut}:card`} place={p.place} choices={p.choices ?? []} onChoose={p.onChoose} inert={inert} />}
      {!card && p.text !== undefined && <Subtitle speaker={p.speaker} text={p.text} lineKey={p.lineKey} onAdvance={inert ? undefined : p.onAdvance} />}
    </div>
  );
}
