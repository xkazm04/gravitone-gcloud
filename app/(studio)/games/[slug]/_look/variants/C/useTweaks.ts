"use client";

// THE OWNER'S TWEAKS ON THE DESK (console direction): the agent proposes a HUD, the owner refines it - but only here,
// for this visit. A tweak is a whole HudStyle held beside the proposal under its id; the monitor and the compare
// sheet draw the tweaked one, the proposal itself is untouched, and nothing is written (the door does not admit
// `look`, and a tweak would need its own act to be kept: a shared change).
import { useState } from "react";

import type { HudStyle } from "@gt/domain/gameLook";

import { moved } from "./params.ts";

export type Tweaks = {
  /** The proposal as the desk draws it: tweaked, else as proposed. */
  readonly of: (h: HudStyle) => HudStyle;
  readonly set: (h: HudStyle) => void;
  readonly reset: (id: string) => void;
  /** The params and colours moved off the proposal. */
  readonly moved: (h: HudStyle) => ReadonlySet<string>;
};

export function useTweaks(): Tweaks {
  const [held, setHeld] = useState<Readonly<Record<string, HudStyle>>>({});
  const of = (h: HudStyle): HudStyle => held[h.id] ?? h;
  return {
    of,
    set: (h) => setHeld((t) => ({ ...t, [h.id]: h })),
    reset: (id) =>
      setHeld((t) => {
        const { [id]: _gone, ...rest } = t;
        return rest;
      }),
    moved: (h) => moved(h, of(h)),
  };
}
