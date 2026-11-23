"use client";

// WHAT THE LOOK'S DRAWS READ (spark games S3 WP-L4): the game, whether it is another device's, its jobs as last read,
// the two look asks and the confirm, and a re-read. The room's Look department provides it from the room (./LookHost.tsx);
// the new game's Look step from its own page (../../new/LookStep.tsx) - so ./Draw.tsx, and the input bay and channel
// editor that hold it, are one desk in both places. It is also the receipt's host (../_room/askHost.tsx).
import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { RoomJob } from "../_live/types.ts";
import type { RoomActs } from "../_room/acts.ts";
import { AskHostProvider, type AskHost } from "../_room/askHost.tsx";

export type LookDesk = Pick<RoomActs, "askArtSample" | "askOrnaments" | "confirm"> & {
  readonly slug: string;
  readonly locked?: string | undefined;
  readonly jobs: readonly RoomJob[];
  readonly refresh: () => void;
};

const Ctx = createContext<LookDesk | null>(null);

export function LookDeskProvider({ value, children }: { readonly value: LookDesk; readonly children: ReactNode }) {
  const { refresh, locked } = value;
  const host = useMemo((): AskHost => ({ refresh, locked }), [refresh, locked]);
  return (
    <Ctx.Provider value={value}>
      <AskHostProvider value={host}>{children}</AskHostProvider>
    </Ctx.Provider>
  );
}

export function useLookDesk(): LookDesk {
  const v = useContext(Ctx);
  if (v === null) throw new Error("a look draw outside a look desk (the room's Look department, or the new game's Look step)");
  return v;
}
