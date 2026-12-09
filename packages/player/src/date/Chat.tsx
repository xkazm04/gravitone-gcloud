"use client";
/* eslint-disable @next/next/no-img-element -- the package runs outside Next, on addresses its host resolved */

import { useLayoutEffect, useRef, type CSSProperties } from "react";

import { Shadow } from "../components/Shadow.tsx";
import { CHAT_CSS } from "./chat.css.ts";
import { DATE_FIXTURE } from "./fixture.ts";
import { feeling, Reply } from "./Reply.tsx";
import type { DateScene } from "./useDateScene.ts";

// DIRECTION B - CHAT OVER THE PICTURE (spark dating-sim S1). The talk is a log you can read back: the picture keeps the left
// of the glass, the right is a column of what was said, headed by her face in its pose and one word for her mood (the
// hidden values as a feeling, never a number). A late paint lands twice: it takes the picture, and it is pinned into the
// log at the moment it belongs to, so the run reads back as a story with its pictures.
//
// Round 2 (owner's fusion): the picture answers too - her face in its pose stands in the shot until a painted moment takes
// it, and the light warms and the camera eases closer as she warms (from Film); a line of the player's she liked carries
// her reaction, one that cooled her is only "Read" (from Phone).

const SHEETS = [CHAT_CSS];

export function Chat({ scene }: { readonly scene: DateScene }) {
  const f = DATE_FIXTURE;
  const { turn, ending, sent, paint, warmth, rows } = scene;
  const pose = ending?.pose ?? turn.pose;
  const face = f.faces[pose] ?? f.faces.neutral;
  const log = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [rows.length, paint]);
  const painted = paint === "painted";
  const warm = { "--warm": String(warmth) } as CSSProperties;
  // The painted moment sits after the answer that asked for it (the third of hers).
  const paintAfter = rows.findIndex((r, i) => r.who === "her" && rows.slice(0, i + 1).filter((x) => x.who === "her").length === 3);
  return (
    <Shadow sheets={SHEETS}>
      <div className="chat" data-end={ending?.kind}>
        <div className="pic" style={warm} aria-hidden="true">
          <div className="shot">
            <img className="plate" src={f.plate} alt="" />
            <img key={face} className="big" data-out={painted || undefined} src={face} alt="" />
            {paint !== "none" && <img className="paint" data-in={painted || undefined} src={f.scene} alt="" />}
            <div className="grade" />
          </div>
          <span className="place">{f.place}</span>
        </div>
        <aside className="col">
          <header className="head">
            <img key={face} className="face" src={face} alt={`${f.name}, ${pose}`} />
            <div>
              <p className="name">{f.name}</p>
              <p className="mood" data-feel={feeling(warmth)} role="status">
                {sent !== undefined ? "…" : feeling(warmth)}
              </p>
            </div>
            <ol className="beats" aria-label="Beats">
              {f.beats.map((b) => (
                <li key={b} data-now={b === f.beat || undefined} title={b} />
              ))}
            </ol>
          </header>
          <ol className="log" ref={log} aria-live="polite">
            {rows.map((r, i) => (
              <li key={i} className={r.who} data-react={r.react}>
                {r.text}
                {r.react === "read" ? (
                  <span className="read">Read</span>
                ) : r.react !== undefined ? (
                  <span className="react" aria-label={`${f.name} ${r.react} this`}>
                    {r.react === "loved" ? "♥" : "☺"}
                  </span>
                ) : null}
                {i === paintAfter && paint !== "none" && (
                  <span className="moment" data-in={paint === "painted" || undefined}>
                    {paint === "painted" ? <img src={f.scene} alt="Mara at the work table, holding a swab to the lamp" /> : <span className="pending" role="img" aria-label="A new picture is being painted" />}
                  </span>
                )}
              </li>
            ))}
            {sent !== undefined && <li className="her typing" aria-label={`${f.name} is answering`} />}
          </ol>
          {ending === undefined ? (
            <Reply suggestions={scene.suggestions} waiting={sent !== undefined} onSend={scene.send} name={f.name} place={`Say something to ${f.name}`} />
          ) : (
            <div className="end">
              <p className="card">{ending.card}</p>
              <button type="button" onClick={scene.retry}>
                {ending.kind === "no" ? `Back to ${ending.back ?? f.beats[0]}` : "Again"}
              </button>
            </div>
          )}
        </aside>
      </div>
    </Shadow>
  );
}
