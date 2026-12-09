"use client";
/* eslint-disable @next/next/no-img-element -- the package runs outside Next, on addresses its host resolved */

import type { Suggestion } from "@gt/domain/gameHeart";
import { feelingOf } from "@gt/domain/gameHeart";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

import { Shadow } from "../components/Shadow.tsx";
import type { Command } from "../input/commands.ts";
import { moveAmong, type Dir } from "../input/nav.ts";
import type { Form } from "../shell/skin.ts";
import { CHAT_CSS } from "./chat.css.ts";
import { Reply } from "./Reply.tsx";
import type { DateRow } from "./talk.ts";
import { DATE, REACTION } from "./words.ts";

// THE DATE SCENE (spark dating-sim WP-D; the owner's pick of S1's three directions, round 2): the picture on the left - the
// place, her face large in the shot in her pose until a painted moment takes it, the light warming and the camera easing
// closer as she warms - and the talk on the right as a log you can read back, headed by her face, one word for her mood
// and the story's beats. A line of the player's she warmed to carries her reaction; one that left her cold is only read.
// Drawn here, kept nowhere: ./DateTalk.tsx plays a talk through it and ./DateEnd.tsx an ending.

export type DateBeat = { readonly id: string; readonly title: string; readonly reached: boolean; readonly now: boolean };
export type DateEndView = { readonly kind: "yes" | "no" | "go"; readonly card?: string; readonly label: string; readonly onPress: () => void };

export type DateSceneProps = {
  readonly name: string;
  /** Her portrait in her pose, resolved. */
  readonly face?: string | undefined;
  readonly pose?: string | undefined;
  /** The screen's picture or its place's plate, resolved. */
  readonly plate?: string | undefined;
  /** A painted picture of the moment, once it landed. */
  readonly painted?: string | undefined;
  readonly painting: boolean;
  readonly place?: string | undefined;
  /** 0..1: the light and the push-in, and one mood word. */
  readonly warmth: number;
  readonly beats: readonly DateBeat[];
  readonly rows: readonly DateRow[];
  /** The rows the screen opened with: the painted moment is pinned after them. */
  readonly opened: number;
  readonly waiting: boolean;
  readonly reply?: { readonly suggestions: readonly Suggestion[]; readonly onSend: (text: string) => void } | undefined;
  readonly end?: DateEndView | undefined;
  readonly onLeave: () => void;
  readonly skin?: Readonly<Record<string, string>> | undefined;
  readonly form?: Form;
  readonly onPad?: ((answer: ((c: Command) => boolean) | null) => void) | undefined;
};

const SHEETS = [CHAT_CSS];
const isDir = (c: Command): c is Dir => c === "left" || c === "right" || c === "up" || c === "down";
const DIRS: Readonly<Record<string, Dir>> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

export function DateScene(p: DateSceneProps) {
  const { name, face, rows, waiting, end, reply, painted, painting } = p;
  // A state, not a ref: the scene is drawn in a shadow root a commit after this component, and the focus waits for it.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [rows.length, painted, painting, waiting]);
  // The focus: the words while the talk goes on, the way on once it ended.
  useLayoutEffect(() => {
    if (waiting) return;
    (end === undefined ? field.current : box?.querySelector<HTMLElement>("button[data-end]"))?.focus({ preventScroll: true });
  }, [waiting, end, box]);

  const pressable = (): readonly HTMLElement[] => [...(box?.querySelectorAll<HTMLElement>("input:not(:disabled), button:not(:disabled)") ?? [])];
  const command = (c: Command): boolean => {
    if (c === "back" || c === "pause") return p.onLeave(), true;
    if (isDir(c)) return moveAmong(pressable(), c), true;
    if (c !== "take") return true;
    const root = box?.getRootNode();
    const now = root instanceof ShadowRoot ? root.activeElement : null;
    const own = field.current;
    if (now instanceof HTMLButtonElement) now.click();
    // A pad has no keys to type with: from an empty field, take goes to the first suggestion.
    else if (own === null || now !== own || own.value.trim() === "") pressable()[0]?.focus({ preventScroll: true });
    else own.form?.requestSubmit();
    return true;
  };
  useEffect(() => {
    if (p.onPad === undefined) return;
    p.onPad(command);
    return () => p.onPad?.(null);
  });
  const onKeyDown = (e: KeyboardEvent): void => {
    // The scene's keys are its own: a letter typed here is a word, not the story's "auto" or "skip".
    e.stopPropagation();
    if (e.key === "Escape") return e.preventDefault(), p.onLeave();
    const dir = DIRS[e.key];
    if (dir !== undefined && !(e.target instanceof HTMLInputElement && (dir === "left" || dir === "right"))) {
      e.preventDefault();
      moveAmong(pressable(), dir);
    }
  };

  const feel = feelingOf(p.warmth);
  const warm = { "--warm": String(p.warmth) } as CSSProperties;
  const moment = painted !== undefined || painting;
  return (
    <Shadow sheets={SHEETS}>
      <div ref={setBox} className="chat" data-form={p.form} data-end={end?.kind} style={p.skin as CSSProperties | undefined} role="dialog" aria-label={name} onKeyDown={onKeyDown}>
        <div className="pic" style={warm} aria-hidden="true">
          <div className="shot">
            {p.plate !== undefined && <img className="plate" src={p.plate} alt="" />}
            {face !== undefined && <img key={face} className="big" data-out={painted !== undefined || undefined} src={face} alt="" />}
            {painted !== undefined && <img className="paint" data-in="" src={painted} alt="" />}
            <div className="grade" />
          </div>
          {p.place !== undefined && <span className="place">{p.place}</span>}
        </div>
        <aside className="col">
          <header className="head">
            {face === undefined ? <span className="face" /> : <img key={face} className="face" src={face} alt={DATE.faceName(name, p.pose)} />}
            <div>
              <p className="name">{name}</p>
              <p className="mood" data-feel={feel} role="status">
                {waiting ? DATE.waiting : feel}
              </p>
            </div>
            {p.beats.length > 0 && (
              <ol className="beats" aria-label={DATE.beats}>
                {p.beats.map((b) => (
                  <li key={b.id} data-now={b.now || undefined} data-reached={b.reached || undefined} aria-label={b.title} aria-current={b.now ? "step" : undefined} />
                ))}
              </ol>
            )}
          </header>
          <ol className="log" ref={log} aria-live="polite">
            {moment && p.opened === 0 && (
              <li className="her">
                <Moment painted={painted} />
              </li>
            )}
            {rows.map((r, i) => (
              <li key={i} className={r.who} data-react={r.react}>
                {r.text}
                {r.react === "read" ? <span className="read">{DATE.read}</span> : r.react === undefined ? null : <span className="react" aria-label={REACTION[r.react].name(name)}>{REACTION[r.react].mark}</span>}
                {moment && i === p.opened - 1 && <Moment painted={painted} />}
              </li>
            ))}
            {waiting && <li className="her typing" aria-label={DATE.answering(name)} />}
          </ol>
          {end !== undefined ? (
            <div className="end">
              {end.card !== undefined && <p className="card">{end.card}</p>}
              <button type="button" data-end="" onClick={end.onPress}>
                {end.label}
              </button>
            </div>
          ) : reply !== undefined ? (
            <Reply suggestions={reply.suggestions} waiting={waiting} onSend={reply.onSend} name={name} field={field} />
          ) : null}
        </aside>
      </div>
    </Shadow>
  );
}

/** The painted moment pinned in the log: a quiet sweep while it is drawn, the picture once it landed. */
function Moment({ painted }: { readonly painted: string | undefined }) {
  return <span className="moment">{painted === undefined ? <span className="pending" role="img" aria-label={DATE.painting} /> : <img src={painted} alt="" />}</span>;
}
