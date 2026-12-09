"use client";

import { useEffect, useRef } from "react";

import { standing } from "../game.ts";
import type { Player } from "../player.ts";
import type { PlayerState } from "../state/state.ts";
import { aheadKey, divert, targetOf } from "./divert.ts";
import { paints, paintStep, PAINT_EVERY_MS, type Painted } from "./paint.ts";
import type { PaintSeam, WorldSeam } from "./seam.ts";

// THE LIVE WORLD WHILE IT IS PLAYED (spark dating-sim WP-D): nothing drawn, two jobs. WRITE-AHEAD: on each screen the
// player stands on (once per step), the world seam writes the next scene while the player reads; its run's scenes join
// the played game (Player.setRun: the walk is kept) and the player's next way on lands there (./divert.ts). No answer, or
// a late one, and the written way on is taken. LATE PAINT: a live scene asks the paint seam on arrival and again while
// its picture is drawn (./paint.ts), and hands what it has to `onPaint`.

export type WorldProps = {
  readonly player: Player;
  readonly s: PlayerState;
  readonly seam?: WorldSeam | undefined;
  readonly paint?: PaintSeam | undefined;
  readonly onPaint: (p: Painted | undefined) => void;
};

export function World({ player, s, seam, paint, onPaint }: WorldProps) {
  const ahead = useRef(new Map<string, string>());
  const on = seam !== undefined && !s.replay;
  useEffect(() => {
    if (!on) return;
    player.setLanding((from, next, choiceId, moves) => divert(player.snapshot().game, from, next, ahead.current.get(aheadKey(from.walk)), choiceId, moves));
    return () => player.setLanding(undefined);
  }, [on, player]);

  const here = standing(s.game, s.play);
  const walk = s.play?.walk;
  const key = walk === undefined ? undefined : aheadKey(walk);
  const writes = on && here !== undefined && here.screen.ending === undefined && here.screen.ask === undefined;
  useEffect(() => {
    if (!writes || seam === undefined || walk === undefined || key === undefined || ahead.current.has(key)) return;
    ahead.current.set(key, "");
    const runId = player.runId;
    seam({ ...(runId === undefined ? {} : { runId }), walk }).then(
      (r) => {
        if (r === null) return;
        player.setRun(r.run);
        ahead.current.set(key, targetOf(r.next));
      },
      () => /* drop: a failed write-ahead is no scene; the written way on is taken */ undefined,
    );
  }, [writes, seam, walk, key, player]);

  const screenId = here?.screen.id;
  const runId = player.runId;
  useEffect(() => {
    if (paint === undefined || screenId === undefined || runId === undefined || !paints(screenId, runId)) return onPaint(undefined);
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const since = Date.now();
    onPaint({ screenId, pending: true });
    const ask = (): void =>
      void paint({ runId, screenId }).then(
        (a) => {
          if (!alive) return;
          const step = paintStep(a, since, Date.now());
          if (step === "again") timer = setTimeout(ask, PAINT_EVERY_MS);
          onPaint(typeof step === "object" ? { screenId, sha: step.sha, pending: false } : { screenId, pending: step === "again" });
        },
        () => (alive ? onPaint({ screenId, pending: false }) : undefined),
      );
    ask();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [paint, screenId, runId, onPaint]);
  return null;
}
