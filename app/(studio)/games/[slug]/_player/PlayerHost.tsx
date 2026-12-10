"use client";

// THE PLAYER OVER THE ROOM (spark games S3 P0; the game's own player since spark game-engine WP-B2): a full-screen overlay
// opened by "Play from here" on a screen card, or by /games/<slug>/play?from=s-N. It is a `sheet` on the layer stack in
// the `gameplay` key mode, so the room's keys stop under it. Inside, the game hears its own keys first: Escape pauses
// the story and walks back out of its pages, and only on the title, where there is nowhere left to go, does it reach
// the layer and close the overlay. Closing selects, in the room, the screen the player was on.
//
// Opened on the start it is the WHOLE game, from the title page with saves; on any other screen it is a TEST from there
// (./usePlayer.ts). The rail switches between the two.
import { useCallback, useRef, useState } from "react";

import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { useLayer } from "@gt/ui/layers/useLayer";

import { playPicks } from "@gt/domain/gameExplore";
import { hereOf } from "@gt/domain/gamePlay";
import type { Play } from "@gt/domain/gameRun";

import type { RoomView } from "../../_port/types.ts";
import type { RoomActs } from "../_room/acts.ts";
import type { Target } from "./devices/useTarget.ts";
import { PLAY_KEYS } from "./keys.ts";
import type { WalkTo } from "./origin.ts";
import { openingOf, switchedTo, type Opening } from "./sandbox.ts";
import type { PinActs } from "./PinBar.tsx";
import { PlayConsole } from "./Player.tsx";
import type { WorldActs } from "./worldSeams.ts";
import h from "./host.module.css";

export type PlayerHostProps = {
  readonly view: RoomView;
  /** The screen the player opens on. */
  readonly from: string;
  /** The walk it opens at the end of, instead of the shortest way to `from`. */
  readonly walk?: WalkTo | undefined;
  readonly keepWalk: RoomActs["keepWalk"];
  readonly live: RoomActs["live"];
  readonly onKept: () => void;
  /** The device it plays on: the room's, shared with the Look department's monitor. */
  readonly target: Target;
  /** The picked menus' stylesheet, read when the player opens. */
  readonly readShell: RoomActs["readShell"];
  readonly onExit: (screenId: string) => void;
  /** (spark dating-sim) The live world's acts (./worldSeams.ts); absent = a world game plays its written screens. */
  readonly worldActs?: WorldActs | undefined;
  /** tiger C1: the pin from play and the hatch's keep with failed rolls (../_actions/pin.ts). */
  readonly pin?: PinActs | undefined;
  /** tiger S1: an as-if game (an audition, a revision's flip): always a test, never the real save store (./sandbox.ts). */
  readonly asIf?: boolean | undefined;
};

export function PlayerHost({ view, from, walk, target, readShell, keepWalk, live, onKept, onExit, pin, asIf = false, worldActs }: PlayerHostProps) {
  const panel = useRef<HTMLElement | null>(null);
  const at = useRef(from);
  // Read once for each opening: the game read again under a test does not move where the test began.
  const [mode, setMode] = useState<Opening>(() => openingOf(view.game, from, walk, asIf));
  const onAt = useCallback(
    (p: Play | undefined): void => {
      at.current = hereOf(p?.walk ?? [])?.screen ?? from;
    },
    [from],
  );
  const exit = (): void => onExit(at.current);
  // A walk given (a kept one, a pin's "play there") whose pick the game no longer opens: the player stands before it.
  const [broke] = useState(() => {
    const played = walk === undefined ? undefined : playPicks(view.game, walk.picks, walk.to, walk.fails);
    const screen = played === undefined ? undefined : hereOf(played.walk)?.screen;
    return played?.closed === undefined || screen === undefined ? undefined : { ...played.closed, screen };
  });
  useLayer(true, { kind: "sheet", mode: "gameplay", panelRef: panel, onClose: exit });
  const owner = view.readOnly === undefined ? undefined : (view.readOnly.ownerName ?? view.readOnly.owner);
  return (
    <section ref={panel} className={h.host} data-role="player" role="dialog" aria-modal="true" aria-label={`Play ${view.game.title}`} tabIndex={-1}>
      <header className={h.bar}>
        <b className={h.title}>{view.game.title}</b>
        {owner !== undefined && <span className={h.owner}>on {owner}</span>}
        <button type="button" className={h.close} onClick={exit}>
          Close
        </button>
      </header>
      <div className={h.body}>
        {!mode.whole && mode.origin === undefined ? (
          <span className={h.none}>{from} · not in this game</span>
        ) : (
          <PlayConsole
            key={String(mode.whole)}
            view={view}
            from={from}
            origin={mode.origin}
            target={target}
            readShell={readShell}
            keepWalk={keepWalk}
            live={live}
            worldActs={worldActs}
            onKept={onKept}
            elsewhere={owner === undefined ? "not on this device" : `drawn on ${owner}`}
            onWhole={(whole) => setMode(switchedTo(view.game, from, walk, whole, asIf))}
            asIf={asIf}
            onAt={onAt}
            pin={pin}
            broke={mode.whole ? undefined : broke}
          />
        )}
      </div>
      <footer className={h.keys}>
        <Keycaps mode="gameplay" label="Play keys" map={PLAY_KEYS} />
      </footer>
    </section>
  );
}
