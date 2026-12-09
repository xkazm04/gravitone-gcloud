"use client";
/* eslint-disable @next/next/no-img-element -- the package runs outside Next, on addresses its host resolved */

import type { CSSProperties } from "react";

import { Shadow } from "../components/Shadow.tsx";
import { DATE_FIXTURE } from "./fixture.ts";
import { FILM_CSS } from "./film.css.ts";
import { feeling, Reply } from "./Reply.tsx";
import type { DateScene } from "./useDateScene.ts";

// DIRECTION A - FILM (spark dating-sim S1). The scene is a film and the player is the camera: the picture fills the glass
// between letterbox bars, her line is a subtitle, and the player's turn is the bottom bar. How it is going is never
// written: the grade warms and the camera eases closer as she does. A late paint dissolves over the shot like a cut; the
// endings close the bars into a title card.

const SHEETS = [FILM_CSS];

export function Film({ scene }: { readonly scene: DateScene }) {
  const f = DATE_FIXTURE;
  const { turn, ending, sent, paint, warmth } = scene;
  const pose = ending?.pose ?? turn.pose;
  const face = f.faces[pose] ?? f.faces.neutral;
  const painted = paint === "painted" && ending === undefined;
  const style = { "--warm": String(warmth) } as CSSProperties;
  return (
    <Shadow sheets={SHEETS}>
      <div className="film" style={style} data-end={ending?.kind}>
        <div className="shot" aria-hidden="true">
          <img className="plate" src={f.plate} alt="" />
          <img key={face} className="face" src={face} alt="" />
          {paint !== "none" && <img className="paint" data-in={painted || undefined} src={f.scene} alt="" />}
          <div className="grade" />
        </div>
        <header className="bar top">
          <span className="beat">{f.beat}</span>
          <span className="place">{f.place}</span>
          {paint === "painting" && <span className="brush" role="img" aria-label="A new picture is being painted" />}
        </header>
        <p className="sr" role="status">{`${f.name} is ${feeling(warmth)}`}</p>
        <div className="sub" aria-live="polite">
          {sent !== undefined ? (
            <p className="you" key={sent}>
              {sent}
            </p>
          ) : (
            <p className="her" key={ending?.say ?? turn.say}>
              <span className="who">{f.name}</span>
              {ending?.say ?? turn.say}
            </p>
          )}
          {sent !== undefined && <p className="wait" aria-label={`${f.name} is answering`} />}
        </div>
        <footer className="bar foot">
          {ending === undefined ? (
            <Reply suggestions={scene.suggestions} waiting={sent !== undefined} onSend={scene.send} name={f.name} />
          ) : (
            <div className="card">
              <p className="title">{ending.card}</p>
              <button type="button" className="again" onClick={scene.retry}>
                {ending.kind === "no" ? `Back to ${ending.back ?? f.beats[0]}` : "Again"}
              </button>
            </div>
          )}
        </footer>
      </div>
    </Shadow>
  );
}
