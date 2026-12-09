"use client";

// What every part of the room reads without being handed it: the game's model, the state, the dispatcher, the
// stage's scroll commands and how a picture is reached on this device. One provider (./Room.tsx) holds it.
import { createContext, useContext, useMemo, type Dispatch, type ReactNode } from "react";

import type { RoomPicture } from "../../_port/types.ts";
import type { RoomLive } from "../_live/types.ts";
import type { WalkTo } from "../_player/origin.ts";
import type { RoomActs } from "./acts.ts";
import { AskHostProvider, type AskHost } from "./askHost.tsx";
import type { RoomModel } from "./model.ts";
import type { RoomAction, RoomState } from "./state.ts";

/** The stage's imperative half: what a ribbon scrub, a search hit or a key asks the scroller to do. */
export type StageCommands = {
  readonly toBeat: (beat: number, smooth: boolean) => void;
  readonly centre: (id: string, smooth: boolean) => void;
  readonly reveal: (id: string) => void;
};

export type RoomCtx = {
  readonly m: RoomModel;
  readonly s: RoomState;
  readonly dispatch: Dispatch<RoomAction>;
  readonly stage: StageCommands;
  /** Select a screen and bring it into view (centred, or only revealed when it is already near). */
  readonly select: (id: string, how?: "centre" | "reveal") => void;
  /** The screen's shown picture; the plate of a location; the sheet of a role. */
  readonly picture: (id: string) => RoomPicture | undefined;
  readonly plate: (locationId: string) => RoomPicture | undefined;
  readonly sheet: (roleId: string) => RoomPicture | undefined;
  /** Where a picture whose bytes are not here was drawn: the owning device, or "not on this device". */
  readonly elsewhere: string;
  /** The owner's acts (WP6a) and a re-read of the server after an act. */
  readonly acts: RoomActs;
  readonly refresh: () => void;
  /** Open the player over the room on a screen (S3 P0; a read-only game plays too), or at the end of a walk. */
  readonly play: (screenId: string, walk?: WalkTo) => void;
  /** Present on a read-only game: the device that owns it, named. Every act control is off. */
  readonly locked?: string;
};

const Ctx = createContext<RoomCtx | null>(null);

export function RoomProvider({ value, children }: { readonly value: RoomCtx; readonly children: ReactNode }) {
  const { refresh, locked } = value;
  const host = useMemo((): AskHost => ({ refresh, locked }), [refresh, locked]);
  return (
    <Ctx.Provider value={value}>
      <AskHostProvider value={host}>{children}</AskHostProvider>
    </Ctx.Provider>
  );
}

export function useRoom(): RoomCtx {
  const v = useContext(Ctx);
  if (v === null) throw new Error("useRoom outside the room's provider");
  return v;
}

/** The relay, presence and the game's jobs: a context of its own, so a job moving re-renders the parts that draw it
 *  (the agent bar, the job marks, casting, the takes) and never the ribbon or the stage. */
const LiveCtx = createContext<RoomLive | null>(null);

export function LiveProvider({ value, children }: { readonly value: RoomLive; readonly children: ReactNode }) {
  return <LiveCtx.Provider value={value}>{children}</LiveCtx.Provider>;
}

export function useLive(): RoomLive {
  const v = useContext(LiveCtx);
  if (v === null) throw new Error("useLive outside the room's provider");
  return v;
}
