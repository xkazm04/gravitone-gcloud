"use client";
/* eslint-disable @next/next/no-img-element -- the package runs outside Next, on addresses its host resolved */

import { useLayoutEffect, useRef } from "react";

import { Shadow } from "../components/Shadow.tsx";
import { DATE_FIXTURE } from "./fixture.ts";
import { PHONE_CSS } from "./phone.css.ts";
import { feeling, Reply } from "./Reply.tsx";
import type { DateScene } from "./useDateScene.ts";

// DIRECTION C - THE PHONE (spark dating-sim S1). The talk happens where people now meet: in a thread on the player's phone,
// held over the place it is about. How it is going is said the way a thread says it: she reacts to a line she liked, and a
// line she didn't is only "Read". A late paint is a photo she sends - blurred while it is drawn, sharp when it lands - and a
// yes arrives as the place and the hour.

const SHEETS = [PHONE_CSS];

export function Phone({ scene }: { readonly scene: DateScene }) {
  const f = DATE_FIXTURE;
  const { turn, ending, sent, paint, warmth, rows } = scene;
  const pose = ending?.pose ?? turn.pose;
  const face = f.faces[pose] ?? f.faces.neutral;
  const thread = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: "smooth" });
  }, [rows.length, paint]);
  // Her warmth after each of her answers, so a line of the player's can be reacted to by what it did.
  const warmths = [...f.turns.map((t) => t.warmth), ending?.kind === "no" ? 0.1 : 1];
  const hersAt = rows.map((_, i) => rows.slice(0, i + 1).filter((x) => x.who === "her").length);
  return (
    <Shadow sheets={SHEETS}>
      <div className="room" data-end={ending?.kind}>
        <img className="bg" src={paint === "painted" ? f.scene : f.plate} alt="" aria-hidden="true" />
        <div className="aside">
          <p className="beat">{f.beat}</p>
          <p className="place">{f.place}</p>
        </div>
        <div className="phone">
          <header className="top">
            <img key={face} className="face" src={face} alt={`${f.name}, ${pose}`} />
            <div>
              <p className="name">{f.name}</p>
              <p className="state" role="status">
                {sent !== undefined ? "typing…" : ending?.kind === "no" ? "" : "online"}
              </p>
            </div>
          </header>
          <p className="sr">{`${f.name} is ${feeling(warmth)}`}</p>
          <ol className="thread" ref={thread} aria-live="polite">
            {rows.map((r, i) => {
              const hers = hersAt[i] ?? 0;
              const next = rows[i + 1];
              const answered = r.who === "you" && next?.who === "her";
              const delta = answered ? (warmths[hers] ?? 0) - (warmths[hers - 1] ?? 0) : 0;
              const react = delta >= 0.2 ? "♥" : delta > 0 ? "☺" : undefined;
              return (
                <li key={i} className={r.who}>
                  <span className="bubble">{r.text}</span>
                  {react !== undefined && (
                    <span className="react" aria-label={react === "♥" ? `${f.name} loved this` : `${f.name} liked this`}>
                      {react}
                    </span>
                  )}
                  {answered && react === undefined && <span className="read">Read</span>}
                  {r.who === "her" && hers === 3 && paint !== "none" && (
                    <span className="photo" data-in={paint === "painted" || undefined}>
                      <img src={paint === "painted" ? f.scene : f.plate} alt={paint === "painted" ? "Mara's photo: the corner of the painting under the lamp" : ""} />
                      {paint === "painting" && <span className="sr">A photo is on its way</span>}
                    </span>
                  )}
                </li>
              );
            })}
            {sent !== undefined && <li className="her typing" aria-label={`${f.name} is typing`} />}
            {ending !== undefined && (
              <li className={`end ${ending.kind}`}>
                <span className="card">{ending.kind === "yes" ? `📍 ${ending.card}` : ending.card}</span>
              </li>
            )}
          </ol>
          {ending === undefined ? (
            <Reply suggestions={scene.suggestions} waiting={sent !== undefined} onSend={scene.send} name={f.name} place="Message" />
          ) : (
            <button type="button" className="again" onClick={scene.retry}>
              {ending.kind === "no" ? `Back to ${ending.back ?? f.beats[0]}` : "Again"}
            </button>
          )}
        </div>
      </div>
    </Shadow>
  );
}
