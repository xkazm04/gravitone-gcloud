"use client";

// THE STORY IN THE GAME'S HUD (spark game-engine WP-B2): what @gt/player hands over (components/frame.ts), drawn with the frame
// the Look department previews - the same stylesheet, custom properties and attributes (../_look/hud.ts) - so the HUD
// the owner picked is the HUD that is played. Over that frame it adds what only a play has: the moving stage in the
// picture's place, the speaker's portrait, a timed choice's bar, why a choice is shut, and the ending.
//
// The line stands in the panel as text and not as a button: a press anywhere on the frame moves the story on (the player
// hears it), and the tools name it for who cannot press a picture.
import type { CSSProperties } from "react";

import type { FrameView } from "@gt/player/components/frame.ts";
import { SAY } from "@gt/player/words";

import type { RoomHud } from "../../_port/types.ts";
import { HUD_DEFAULT_SCALE, hudData, hudVars } from "../_look/hud.ts";
import h from "../_look/hud.module.css";
import f from "./frame.module.css";

const CORNERS = ["tl", "tr", "bl", "br"] as const;

export function PlayFrame({
  v,
  absent,
}: {
  readonly v: FrameView<RoomHud>;
  readonly absent: string;
}) {
  const panel =
    !v.bare &&
    v.ending === undefined &&
    (v.text !== undefined || v.choices.length > 0);
  const vars = hudVars(v.hud, v.form);
  // A HUD comes at the player's size and contrast already; the studio's own type, for a game with none, is sized here.
  const plain =
    v.hud === undefined
      ? ({
          ...vars,
          "--hud-subtitle-size": String(
            HUD_DEFAULT_SCALE.subtitle * v.asked.textSize,
          ),
          "--hud-speaker-size": String(
            HUD_DEFAULT_SCALE.speaker * v.asked.textSize,
          ),
          "--hud-choice-size": String(
            HUD_DEFAULT_SCALE.choice * v.asked.textSize,
          ),
        } as CSSProperties)
      : vars;
  return (
    <div
      className={`${h.frame} ${f.frame}`}
      style={plain}
      data-contrast={v.hud === undefined ? v.asked.contrast : undefined}
      {...hudData(v.hud, v.form)}
      data-device={v.device}
      data-still={v.still ? "" : undefined}
      data-face={panel && v.portrait !== undefined ? "" : undefined}
    >
      <div className={h.pic}>
        {v.stage}
        {!v.pictured && <span className={h.absent}>{absent}</span>}
      </div>
      {panel && (
        <div className={h.panel}>
          {v.hud?.ornamentUrls?.corner !== undefined &&
            CORNERS.map((c) => (
              <i key={c} className={h.corner} data-c={c} aria-hidden="true" />
            ))}
          {v.portrait !== undefined && (
            // eslint-disable-next-line @next/next/no-img-element -- a game's own drawing, by its blob address
            <img className={f.face} src={v.portrait} alt="" />
          )}
          {v.text !== undefined ? (
            <div className={h.words}>
              {v.speaker !== undefined && (
                <span className={h.speaker}>{v.speaker}</span>
              )}
              <span className={h.text}>{v.line}</span>
              <i
                className={f.more}
                data-up={v.full ? "" : undefined}
                aria-hidden="true"
              />
            </div>
          ) : (
            <>
              {v.recall !== undefined && (
                <p className={f.recall}>
                  {v.recall.speaker !== undefined && (
                    <span className={h.speaker}>{v.recall.speaker}</span>
                  )}
                  <span>{v.recall.text}</span>
                </p>
              )}
              <ol className={h.choices}>
                {v.choices.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className={`${h.choice} ${f.choice}`}
                      data-choice={c.id}
                      data-locked={c.locked === true ? "" : undefined}
                      disabled={c.locked === true}
                      onClick={() => v.choose(c.id)}
                    >
                      {c.key !== undefined &&
                        (v.device === "desktop" || v.keyed) && (
                          <span className={h.key}>{c.key}</span>
                        )}
                      <span>
                        {c.label}
                        {c.note !== undefined && (
                          <span className={f.note}>{c.note}</span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
          {v.timed !== undefined && (
            <i
              className={f.timer}
              role="timer"
              aria-label={`${SAY.timed}: ${v.timed} s`}
              style={{ "--for": `${v.timed}s` } as CSSProperties}
              data-paused={v.paused ? "" : undefined}
            />
          )}
        </div>
      )}
      {!v.bare && (v.ending !== undefined || v.stranded) && (
        <div className={f.end}>
          <b className={f.endName}>{v.ending?.name ?? v.title}</b>
          <div className={f.ways}>
            <button
              type="button"
              className={`${h.choice} ${f.choice}`}
              onClick={v.again}
            >
              {SAY.again}
            </button>
            <button
              type="button"
              className={`${h.choice} ${f.choice}`}
              onClick={v.toTitle}
            >
              {SAY.titlePage}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
