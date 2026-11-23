"use client";

// WHAT A RECEIPT NEEDS FROM WHERE IT IS DRAWN (spark games S3 WP-L4): a re-read after a launch, and whether the game is
// another device's (every press off). The room provides it from its own context (./RoomContext.tsx RoomProvider); the
// new game's Look step provides its own (../../new/LookStep.tsx), so ./Ask.tsx's receipt is the one receipt in both.
import { createContext, useContext, type ReactNode } from "react";

export type AskHost = {
  readonly refresh: () => void;
  /** Present on a read-only game: the device that owns it, named. */
  readonly locked?: string | undefined;
};

const Ctx = createContext<AskHost | null>(null);

export function AskHostProvider({ value, children }: { readonly value: AskHost; readonly children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAskHost(): AskHost {
  const v = useContext(Ctx);
  if (v === null) throw new Error("a receipt outside a receipt host (the room, or the new game's Look step)");
  return v;
}
