"use client";

// THE PLAYER'S STATE, hoisted out of every variant (spark games S3 P0). A play-through opened on screen X starts with
// the flags of the shortest play-through from the start to X (@gt/domain/gamePlay flagsOnShortestPath) and that path
// behind it, so Back walks the road a player would have come by; a screen no play-through reaches starts at the
// declared initial flags with nothing behind it, and says so (`reached`). The walk itself is pure (gamePlay): a
// choice the flags close is refused there, not here.
//
// Subtitles advance line by line. With the voice on, a line's take plays as the line comes up, through the room's one
// ear (@gt/ui useEar: one element, a watchdog, the element's own error words), and the next line follows the take's
// end. A take that will not play reads as text from then on (`unheard`), and its failure is shown verbatim. A line
// with no take waits for the owner (`next`).
import { useCallback, useEffect, useMemo, useState } from "react";

import { useEar } from "@gt/ui/components/audio/useEar.ts";

import type { FlagValue } from "@gt/domain/game";
import { back as stepBack, changedFlags, choose as chooseIn, flagsOnShortestPath, hereOf, initialFlags, offered, startWalk, takenOn, type FlagState, type Walk } from "@gt/domain/gamePlay";

import type { PlayView } from "./playView.ts";
import type { PlayerActs, PlayerState } from "./types.ts";

type Origin = { readonly walk: Walk; readonly reached: boolean };
type Pos = { readonly walk: Walk; readonly line: number };

/** Where a play-through opened on `from` begins; null for a screen the game lacks. */
export function originOf(view: PlayView, from: string): Origin | null {
  if (!view.screens.some((s) => s.id === from)) return null;
  const p = flagsOnShortestPath(view, from);
  return p !== null ? { walk: p.path, reached: true } : { walk: [{ screen: from, flags: initialFlags(view) }], reached: false };
}

export function usePlayer(view: PlayView, from: string, onExit: (screenId: string) => void): { readonly state: PlayerState | null; readonly acts: PlayerActs } {
  const screens = useMemo(() => new Map(view.screens.map((s) => [s.id, s])), [view]);
  const origin = useMemo(() => originOf(view, from), [view, from]);
  const [pos, setPos] = useState<Pos>({ walk: origin?.walk ?? [], line: 0 });
  const [voiceOn, setVoiceOn] = useState(true);
  const [unheard, setUnheard] = useState<ReadonlySet<string>>(new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const ear = useEar();
  const { play, stop } = ear;
  /** An owner's stop: the take that stops next is not an ending, so no line follows it. */
  const [hush, setHush] = useState(false);
  const [lastAt, setLastAt] = useState<string | null>(null);

  const here = hereOf(pos.walk);
  const screen = here === undefined ? undefined : screens.get(here.screen);
  const lineNow = screen?.lines[pos.line];
  const step = `${pos.walk.length}:${here?.screen ?? ""}`;

  // A take that stopped sounding, read off the ear between renders (the stored-previous-value pattern, not an
  // effect): ended on the line still up, the next line comes up; failed, the line reads as text from now on.
  if (ear.at !== lastAt) {
    setLastAt(ear.at);
    if (ear.at === null && lastAt !== null) {
      const was = screen?.lines.find((l) => l.take === lastAt);
      if (hush) setHush(false);
      // The browser refusing sound before the page was pressed (a pasted /play link) is not the take's fault: the
      // voice goes off, and the owner's next press on it is the gesture that lets it play.
      else if (ear.failed?.startsWith("NotAllowedError") === true) setVoiceOn(false);
      else if (was !== undefined && ear.failed !== null) setUnheard((u) => new Set(u).add(was.id));
      else if (was !== undefined && was.id === lineNow?.id) setPos((p) => ({ ...p, line: p.line + 1 }));
    }
  }

  // A line coming up with the voice on plays its take; a line without one silences the last. The ear is the external
  // system here: this effect only drives it.
  useEffect(() => {
    if (!voiceOn || step === "") return;
    if (lineNow?.take !== undefined && !unheard.has(lineNow.id)) play(lineNow.take);
    else stop();
  }, [voiceOn, step, lineNow, unheard, play, stop]);

  const quiet = useCallback((): void => {
    if (ear.at !== null) setHush(true);
    stop();
  }, [ear.at, stop]);
  const go = useCallback((walk: Walk): void => setPos((p) => (walk === p.walk ? p : { walk, line: 0 })), []);

  const restartWalk = origin?.walk ?? [];
  const acts: PlayerActs = {
    choose: (id) => go(chooseIn(view, pos.walk, id)),
    back: () => go(stepBack(pos.walk)),
    jump: (at) => go(pos.walk.slice(0, at + 1)),
    restart: () => go(restartWalk),
    startOver: () => go(startWalk(view) ?? restartWalk),
    next: () => setPos((p) => ({ ...p, line: Math.min(p.line + 1, screen?.lines.length ?? 0) })),
    prev: () => setPos((p) => ({ ...p, line: Math.max(0, p.line - 1) })),
    skipLines: () => {
      quiet();
      setPos((p) => ({ ...p, line: screen?.lines.length ?? 0 }));
    },
    setFlag: (name: string, value: FlagValue) => acts.setFlags({ ...(here?.flags ?? {}), [name]: value }),
    setFlags: (flags: FlagState) => {
      if (here === undefined) return;
      setPos((p) => ({ ...p, walk: [...p.walk.slice(0, -1), { ...here, flags }] }));
    },
    toggleVoice: () => {
      if (voiceOn) quiet();
      setVoiceOn((v) => !v);
    },
    playLine: (lineId) => {
      const l = screen?.lines.find((x) => x.id === lineId);
      if (l?.take === undefined) return;
      if (l.take === ear.at) return quiet();
      play(l.take);
    },
    stopVoice: quiet,
    toggleDrawer: () => setDrawerOpen((o) => !o),
    exit: () => {
      quiet();
      onExit(here?.screen ?? from);
    },
  };

  if (origin === null || here === undefined || screen === undefined) return { state: null, acts };
  const lines = screen.lines.length;
  const state: PlayerState = {
    from,
    reached: origin.reached,
    origin: origin.reached ? origin.walk : [],
    walk: pos.walk,
    here,
    screen,
    offered: offered(screen, here.flags, takenOn(pos.walk)),
    changed: changedFlags(pos.walk),
    line: Math.min(pos.line, lines),
    linesDone: pos.line >= lines,
    voice: { on: voiceOn, playing: screen.lines.find((l) => l.take !== undefined && l.take === ear.at)?.id ?? null, failed: ear.failed, unheard },
    drawerOpen,
  };
  return { state, acts };
}
