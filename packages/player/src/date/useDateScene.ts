"use client";

import { useEffect, useRef, useState } from "react";

import { DATE_FIXTURE, type Ending, type Suggestion, type Turn } from "./fixture.ts";

// THE DATE SCENE ON ITS FIXTURE (spark dating-sim S1, prototype only): the talk the three directions draw. A line sent waits
// for her answer as a live turn would (the seat's budget is 8 s; the fixture answers in 2.4 s), and the answer that starts
// a late paint draws its picture while the talk goes on (Codex takes 1-2 minutes; the fixture takes 9 s, said so on the
// reviewer's bar). `jump` puts the scene in any state a reviewer wants to judge.

export const ANSWER_MS = 2400;
export const PAINT_MS = 9000;

/** How she took a line of the player's, read off what it did to her warmth: a reaction, or only "read". Never a number. */
export type React = "loved" | "liked" | "read";
export type Row = { readonly who: "her" | "you"; readonly text: string; readonly react?: React };
export type Paint = "none" | "painting" | "painted";
export type Jump = "opening" | "waiting" | "painting" | "painted" | "yes" | "no";
export const JUMPS: readonly Jump[] = ["opening", "waiting", "painting", "painted", "yes", "no"];

export type DateScene = {
  readonly turn: Turn;
  readonly rows: readonly Row[];
  /** The line on its way to her, while she answers. */
  readonly sent?: string;
  readonly paint: Paint;
  readonly ending?: Ending;
  readonly suggestions: readonly Suggestion[];
  readonly warmth: number;
  readonly send: (text: string) => void;
  readonly retry: () => void;
  readonly jump: (j: Jump) => void;
  readonly at: Jump | "talk";
};

type S = { readonly i: number; readonly asked: Readonly<Record<number, string>>; readonly sent?: string; readonly paint: Paint; readonly ending?: "yes" | "no" };
const START: S = { i: 0, asked: {}, paint: "none" };
const TURNS: readonly Turn[] = DATE_FIXTURE.turns;
const LAST = TURNS.length - 1;

export function useDateScene(): DateScene {
  const [s, setS] = useState<S>(START);
  const timers = useRef<number[]>([]);
  const clear = (): void => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => clear, []);
  const later = (ms: number, f: () => void): void => {
    timers.current.push(window.setTimeout(f, ms));
  };

  const paintLater = (): void => later(PAINT_MS, () => setS((x) => (x.paint === "painting" ? { ...x, paint: "painted" } : x)));

  const send = (text: string): void => {
    const said = text.trim();
    if (said === "" || s.sent !== undefined || s.ending !== undefined) return;
    setS((x) => ({ ...x, sent: said }));
    later(ANSWER_MS, () =>
      setS((x) => {
        if (x.i >= LAST) return { ...x, sent: undefined, ending: /worth|sell|price|money/i.test(said) ? "no" : "yes", asked: { ...x.asked, [x.i + 1]: said } };
        const i = x.i + 1;
        const paints = TURNS[i]?.paints === true;
        if (paints) paintLater();
        return { ...x, i, sent: undefined, asked: { ...x.asked, [i]: said }, paint: paints ? "painting" : x.paint };
      }),
    );
  };

  const jump = (j: Jump): void => {
    clear();
    if (j === "opening") return setS(START);
    if (j === "waiting") return setS({ i: 1, asked: {}, paint: "none", sent: "What's under the varnish? That corner looks wrong." });
    if (j === "painting") {
      paintLater();
      return setS({ i: 2, asked: {}, paint: "painting" });
    }
    if (j === "painted") return setS({ i: 2, asked: {}, paint: "painted" });
    setS({ i: LAST, asked: {}, paint: "painted", ending: j });
  };

  const turn = TURNS[s.i] ?? TURNS[0]!;
  const ending = s.ending === undefined ? undefined : DATE_FIXTURE[s.ending];
  const rows: Row[] = [];
  TURNS.slice(0, s.i + 1).forEach((t, k) => {
    const asked = s.asked[k] ?? t.asked;
    if (asked !== undefined) rows.push({ who: "you", text: asked });
    rows.push({ who: "her", text: t.say });
  });
  if (ending !== undefined) rows.push({ who: "you", text: s.asked[LAST + 1] ?? ending.asked }, { who: "her", text: ending.say });
  if (s.sent !== undefined) rows.push({ who: "you", text: s.sent });
  // Her warmth after each of her answers; a line of the player's answered by her is marked with what it did.
  const warmths = [...TURNS.map((t) => t.warmth), ending?.kind === "no" ? 0.1 : 1];
  const marked = rows.map((r, i): Row => {
    if (r.who !== "you" || rows[i + 1]?.who !== "her") return r;
    const n = rows.slice(0, i + 2).filter((x) => x.who === "her").length - 1;
    const delta = (warmths[n] ?? 0) - (warmths[n - 1] ?? 0);
    return { ...r, react: delta >= 0.2 ? "loved" : delta > 0 ? "liked" : "read" };
  });

  const at: DateScene["at"] = s.ending ?? (s.sent !== undefined ? "waiting" : s.paint === "painting" ? "painting" : s.paint === "painted" && s.i === 2 ? "painted" : s.i === 0 ? "opening" : "talk");
  return {
    turn,
    rows: marked,
    ...(s.sent === undefined ? {} : { sent: s.sent }),
    paint: s.paint,
    ...(ending === undefined ? {} : { ending }),
    suggestions: turn.suggestions,
    warmth: ending?.kind === "no" ? 0.1 : ending?.kind === "yes" ? 1 : turn.warmth,
    send,
    retry: () => jump("opening"),
    jump,
    at,
  };
}
