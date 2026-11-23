"use client";

// A HUD RE-FLOWED FOR A PHONE IN PORTRAIT (console direction): the picture cropped to the top of the screen, the line
// panel under it, and the choices as full-width tap targets at the foot, inside the thumb's reach. The HudStyle is
// read through the same custom properties and data attributes as the shared frame (../../../../_look/hud.ts), so the
// faces, colours and shapes are the proposal's own; what a portrait screen cannot keep (a side panel, a row of
// choices) is said by ./devices.ts reflowOf, not hidden.
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import { hudData, hudVars } from "../../../../_look/hud.ts";
import type { ScreenFeed } from "./DeviceScreen.tsx";
import s from "./phone.module.css";

export function PhoneHud({ feed, safe, width }: { readonly feed: ScreenFeed; readonly safe: boolean; readonly width: number }) {
  const { hud, picture, alt, absent, speaker, text, choices, onChoose, onAdvance, over } = feed;
  const showChoices = choices.length > 0;
  const words = (
    <>
      {speaker !== undefined && <span className={s.speaker}>{speaker}</span>}
      {text !== undefined && <span className={s.text}>{text}</span>}
    </>
  );
  return (
    <div className={s.phone} style={hudVars(hud)} {...hudData(hud)}>
      <div className={s.pic}>
        {picture !== undefined ? <Plate src={picture} alt={alt} width={width} className={s.img} /> : <PlateMissing label={absent} className={s.img} />}
        {over !== undefined && <div className={s.over}>{over}</div>}
      </div>
      {(showChoices || text !== undefined) && (
        <div className={s.panel}>
          {showChoices ? (
            <ol className={s.choices}>
              {choices.map((c) => (
                <li key={c.id}>
                  <button type="button" className={s.choice} data-locked={c.locked === true ? "" : undefined} disabled={c.locked === true || onChoose === undefined} onClick={() => onChoose?.(c.id)}>
                    {c.label}
                  </button>
                </li>
              ))}
            </ol>
          ) : onAdvance !== undefined ? (
            <button type="button" className={s.words} onClick={onAdvance} aria-label={`${speaker === undefined ? "" : `${speaker}: `}${text ?? ""}. Next line`}>
              {words}
              <span className={s.tap} aria-hidden="true">
                tap
              </span>
            </button>
          ) : (
            <div className={s.words}>{words}</div>
          )}
        </div>
      )}
      {safe && (
        <div className={s.limits} aria-hidden="true">
          <span className={s.top}>
            <b>notch</b>
          </span>
          <span className={s.reach}>
            <b>thumb reach</b>
          </span>
          <span className={s.bottom} />
        </div>
      )}
    </div>
  );
}
