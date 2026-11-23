"use client";

// THE LOOK DEPARTMENT'S STATE, hoisted out of every variant (spark games S3 P0): the proposals as the room read them,
// the owner's picks (held by the room for this visit, so the player draws in the HUD just picked; nothing is written
// until the build phase admits `look` on the door), a preview of one HUD over one screen, and the ask for three new.
//
// THE ASK IS A DIRECTION, not a call: a fixed short text on the relay (`say`, focused on the screen in hand), the same
// as the one-press directions. The app never calls a model; the agent answers by writing the game, and the room's
// feed re-reads it.
import { useState } from "react";

import type { RoomView } from "../../_port/types.ts";
import type { RoomActs } from "../_room/acts.ts";
import type { LookActs, LookAsk, LookState } from "./types.ts";

export type LookPicks = { readonly hud: string | null; readonly art: string | null };

/** The words each ask sends. */
export const ASK_WORDS: Readonly<Record<LookAsk, string>> = { hud: "three HUD styles", art: "three art styles" };

export function useLook(o: {
  readonly view: RoomView;
  readonly sel: string;
  readonly picks: LookPicks;
  readonly onPick: (p: LookPicks) => void;
  readonly say: RoomActs["say"];
  readonly select: (id: string) => void;
  readonly refresh: () => void;
}): { readonly state: LookState; readonly acts: LookActs } {
  const { view, sel, picks, onPick, say, select, refresh } = o;
  const [preview, setPreview] = useState<LookState["preview"]>(null);
  const [asking, setAsking] = useState<LookAsk | null>(null);
  const [asked, setAsked] = useState<ReadonlySet<LookAsk>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const ask = async (what: LookAsk): Promise<void> => {
    if (asking !== null) return;
    setAsking(what);
    setError(null);
    const r = await say({ slug: view.game.slug, text: ASK_WORDS[what], focus: sel }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
    setAsking(null);
    if (!r.ok) return setError(r.error.error);
    setAsked((a) => new Set(a).add(what));
    refresh();
  };

  const state: LookState = {
    source: view.look.source,
    hud: view.look.hud,
    art: view.look.art,
    pickedHud: picks.hud ?? view.look.pickedHud ?? null,
    pickedArt: picks.art ?? view.look.pickedArt ?? null,
    preview,
    asking,
    asked,
    error,
  };
  const acts: LookActs = {
    pickHud: (id) => onPick({ ...picks, hud: id }),
    pickArt: (id) => onPick({ ...picks, art: id }),
    ask: (what) => void ask(what),
    preview: (hudId, screenId) => setPreview({ hudId, screenId }),
    closePreview: () => setPreview(null),
    select,
  };
  return { state, acts };
}
