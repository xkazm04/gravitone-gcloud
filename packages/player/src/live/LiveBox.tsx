"use client";
/* eslint-disable @next/next/no-img-element -- the package runs outside Next, on addresses its host resolved */

import type { Role } from "@gt/domain/game";
import { portraitFor } from "@gt/domain/gamePortrait";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from "react";

import { Shadow } from "../components/Shadow.tsx";
import type { Command } from "../input/commands.ts";
import { moveAmong, type Dir } from "../input/nav.ts";
import type { MediaResolver } from "../media.ts";
import type { Form } from "../shell/skin.ts";
import { LIVE_CSS } from "./live.css.ts";
import { heard, START, turnsLeft, type LiveSeam, type LiveTalk } from "./seam.ts";
import { ASKS, LIVE } from "./words.ts";

export type { LiveSeam } from "./seam.ts";

// A LIVE SCREEN'S TALK (spark game-mechanics WP-6): the player asks in their own words, the role answers with its portrait in
// the answer's pose, the turns left are counted, and the talk ends on a named choice (`onOutcome`), on its last answer, on
// no answer or on the player's leave (`onDone`: the choices appear). Keys typed here are the box's own and never reach the
// story; a pad reaches it through the handler the box hands to `onPad`, which the player asks first while the box is up.

export type LiveBoxProps = {
  /** The screen talked on; an outcome must name one of `choices` (the player passes the open ones). */
  readonly screen: { readonly id: string; readonly choices: readonly { readonly id: string; readonly label: string }[] };
  readonly role: Pick<Role, "id" | "name" | "portraits">;
  readonly live: LiveSeam;
  readonly turnsMax: number;
  readonly onOutcome: (choiceId: string) => void;
  readonly onDone: () => void;
  /** The role's own line the talk opens on, shown until its first answer. */
  readonly opener?: string;
  /** Where the portraits are (the player's own resolver). */
  readonly media: MediaResolver;
  /** The skin's variables (../shell/skin.ts), so the box wears the game's colours and faces. */
  readonly skin?: Readonly<Record<string, string>>;
  readonly form?: Form;
  /** Handed the box's answer to a pad command while it is up, and null when it goes. */
  readonly onPad?: (answer: ((c: Command) => boolean) | null) => void;
};

const SHEETS = [LIVE_CSS];
const HOST: CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };
const isDir = (c: Command): c is Dir => c === "left" || c === "right" || c === "up" || c === "down";

export function LiveBox({ screen, role, live, turnsMax, onOutcome, onDone, opener, media, skin, form = "landscape", onPad }: LiveBoxProps) {
  // A state, not a ref: the box is drawn in a shadow root a commit after this component, and the focus waits for it.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const [talk, setTalk] = useState<LiveTalk>(START);
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const left = turnsLeft(talk, turnsMax);
  const end = talk.end;
  const choiceIds = screen.choices.map((c) => c.id);
  const face = portraitFor(role, talk.last?.pose);
  const faceUrl = face === undefined ? undefined : media(face.blobSha, "portrait");
  const outcomeLabel = end?.kind === "outcome" ? screen.choices.find((c) => c.id === end.choiceId)?.label : undefined;

  // No answer at all: the choices appear at once, with nothing to read first.
  useEffect(() => {
    if (end?.kind === "none") onDone();
  }, [end, onDone]);

  // The focus: the words while the talk goes on, the way on once it ended.
  useLayoutEffect(() => {
    if (asking) return;
    const target = end === undefined ? field.current : box?.querySelector<HTMLElement>("button[data-end]");
    target?.focus({ preventScroll: true });
  }, [asking, end, box]);

  const ask = (words: string): void => {
    const asked = words.trim();
    if (asked === "" || asking || end !== undefined || left === 0) return;
    setAsking(true);
    live({ screenId: screen.id, history: talk.history, text: asked }).then(
      (answer) => {
        if (!alive.current) return;
        setTalk((t) => heard(t, asked, answer, turnsMax, choiceIds));
        setText("");
        setAsking(false);
      },
      () => {
        if (!alive.current) return;
        setTalk((t) => heard(t, asked, null, turnsMax, choiceIds));
        setAsking(false);
      },
    );
  };

  const buttons = (): readonly HTMLElement[] => [...(box?.querySelectorAll<HTMLElement>("input, button:not(:disabled)") ?? [])];
  const command = (c: Command): boolean => {
    if (c === "back" || c === "pause") return onDone(), true;
    if (isDir(c)) return moveAmong(buttons(), c), true;
    if (c === "take") {
      const root = box?.getRootNode();
      const now = root instanceof ShadowRoot ? root.activeElement : null;
      if (now instanceof HTMLButtonElement) now.click();
      else if (now === field.current) ask(text);
      else buttons()[0]?.focus({ preventScroll: true });
      return true;
    }
    // Every other command is the story's, and the story waits while the talk is up.
    return true;
  };
  useEffect(() => {
    if (onPad === undefined) return;
    onPad(command);
    return () => onPad(null);
  });

  const onKeyDown = (e: KeyboardEvent): void => {
    // The box's keys are its own: a letter typed here is a word, not the story's "auto" or "skip".
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      onDone();
      return;
    }
    const dir: Dir | undefined = e.key === "ArrowUp" ? "up" : e.key === "ArrowDown" ? "down" : e.key === "ArrowLeft" ? "left" : e.key === "ArrowRight" ? "right" : undefined;
    if (dir !== undefined && !(e.target instanceof HTMLInputElement && (dir === "left" || dir === "right"))) {
      e.preventDefault();
      moveAmong(buttons(), dir);
    }
  };
  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    ask(text);
  };

  return (
    <Shadow sheets={SHEETS} style={HOST}>
      <div ref={setBox} className="live" data-form={form} style={skin as CSSProperties | undefined} role="dialog" aria-label={role.name} onKeyDown={onKeyDown}>
        {faceUrl !== undefined && <img className="face" src={faceUrl} alt={`${role.name}${talk.last?.pose === undefined ? "" : `, ${talk.last.pose}`}`} />}
        <div className="said">
          <p className="who">
            <span>{role.name}</span>
            <span className="left" role="status" aria-label={LIVE.leftName(left, turnsMax)}>
              {LIVE.left(left, turnsMax)}
            </span>
          </p>
          <p className="say" aria-live="polite" aria-busy={asking}>
            {asking ? LIVE.waiting : (talk.last?.say ?? opener ?? "")}
          </p>
        </div>
        <div className="talk">
          {end === undefined ? (
            <>
              <form onSubmit={onSubmit}>
                <input ref={field} value={text} maxLength={LIVE.max} disabled={asking} aria-label={LIVE.askName(role.name)} onChange={(e) => setText(e.currentTarget.value)} />
                <button type="submit" disabled={asking || text.trim() === ""}>
                  {LIVE.ask}
                </button>
              </form>
              <div className="row">
                {ASKS.map((q) => (
                  <button key={q} type="button" className="soft" disabled={asking} onClick={() => ask(q)}>
                    {q}
                  </button>
                ))}
                <button type="button" className="soft" onClick={onDone}>
                  {LIVE.leave}
                </button>
              </div>
            </>
          ) : (
            <div className="row">
              {end.kind === "outcome" ? (
                <button type="button" data-end="" onClick={() => onOutcome(end.choiceId)}>
                  {outcomeLabel ?? LIVE.goOn}
                </button>
              ) : (
                <button type="button" data-end="" onClick={onDone}>
                  {LIVE.goOn}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Shadow>
  );
}
