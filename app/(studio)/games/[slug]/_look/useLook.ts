"use client";

// THE LOOK DEPARTMENT'S STATE (spark games S3; WP-L1 makes the look the game's own): the proposals and picks as the
// room shows them (the game's, or a pending act's answer, ./overlay.ts), the owner's session tweaks, the HUD on the
// monitor, and the ask for three new.
//
// EVERY PICK IS WRITTEN. Arming a channel, patching an input, keeping a tweak and dropping a tuned HUD are the store's
// acts (lib/games/look.ts through ../_actions/acts.ts), each made against the stamp the room read. The room draws the
// answer at once (the same pure act, ./overlay.ts) and takes it back on a refusal, whose sentence is shown verbatim.
// A read-only game takes none of them.
//
// A TWEAK GOES THROUGH ONE DOOR, `acts.tweak(hudId, next | null)`: held here for the visit until the owner keeps it
// (`acts.keep`, a tuned HUD on the game) or resets it (null, local only).
//
// THE ASK IS A DIRECTION, not a call: a fixed short text on the relay (`say`, focused on the screen in hand), the same
// as the one-press directions. The app never calls a model; the agent answers by writing the game, and the room's
// feed re-reads it. An ask reads pending while the say is filed, asked once it is, and answered once a turn answers
// that say (the live read's `answered`: the newest say a turn answered, and with it every earlier one) - the agent's
// `look_propose` files that turn after its round is written, so the re-read it brings carries the three.
import { useRef, useState, type Dispatch, type SetStateAction } from "react";

import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { GameLook, HudStyle } from "@gt/domain/gameLook";
import { dropHudIn, pickArtIn, pickHudIn, pickShellIn, saveTweakIn } from "@gt/domain/gameLookActs";

import type { RoomLook, RoomShells, RoomView } from "../../_port/types.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { ActDone } from "../_actions/inputs.ts";
import type { RoomActs } from "../_room/acts.ts";
import { bareHud } from "./hud.ts";
import { lookAfter, type LookOverlay } from "./overlay.ts";
import type { LookActs, LookAsk, LookState } from "./types.ts";

/** The words each ask sends. */
export const ASK_WORDS: Readonly<Record<LookAsk, string>> = { hud: "three HUD styles", art: "three art styles", menus: "three menus" };

const said = (e: unknown): { readonly ok: false; readonly error: { readonly error: string } } => ({ ok: false, error: { error: e instanceof Error ? e.message : String(e) } });

export function useLook(o: {
  readonly view: RoomView;
  /** The look as the room shows it (./overlay.ts shownLook), and the pending act's answer it is drawn from. */
  readonly look: RoomLook;
  readonly shells: RoomShells;
  readonly overlay: LookOverlay | null;
  readonly onOverlay: Dispatch<SetStateAction<LookOverlay | null>>;
  readonly sel: string;
  /** The newest say a turn has answered (the room's live read). */
  readonly answered?: { readonly turnId: string; readonly at: string } | undefined;
  readonly acts: Pick<RoomActs, "say" | "pickHud" | "pickArt" | "pickShell" | "saveTweak" | "dropHud">;
  readonly locked: boolean;
  readonly select: (id: string) => void;
  readonly refresh: () => void;
}): { readonly state: LookState; readonly acts: LookActs } {
  const { view, look, shells, overlay, onOverlay, sel, answered: through, acts: room, locked, select, refresh } = o;
  const [preview, setPreview] = useState<LookState["preview"]>(null);
  const [asking, setAsking] = useState<LookAsk | null>(null);
  // Each ask's say, by what it asked: its turn id and when it was said.
  const [sent, setSent] = useState<ReadonlyMap<LookAsk, { readonly turnId: string; readonly at: string }>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [tweaks, setTweaks] = useState<Readonly<Record<string, HudStyle>>>({});
  // The newest stamp an act answered: a second act before the re-read lands is made against it, not the old read.
  const last = useRef<string | null>(null);
  const slug = view.game.slug;
  const stamp = (): string => (last.current !== null && last.current > view.game.updatedAt ? last.current : view.game.updatedAt);

  const ask = async (what: LookAsk): Promise<void> => {
    if (asking !== null) return;
    setAsking(what);
    setError(null);
    // Focused on the screen in hand - when there is one: a new game's Look step may stand on its concept (WP-L4).
    const focus = view.game.screens.some((x) => x.id === sel) ? { focus: sel } : {};
    const r = await room.say({ slug, text: ASK_WORDS[what], ...focus }).catch(said);
    setAsking(null);
    if (!r.ok) return setError(r.error.error);
    setSent((m) => new Map(m).set(what, { turnId: r.value.turnId, at: r.value.at }));
    refresh();
  };

  /** One look act: drawn at once, written against the stamp read, taken back on a refusal. */
  const land = async <T extends ActDone>(op: (g: Game, l: GameLook) => Result<Game>, call: (expectUpdatedAt: string) => Promise<ActionResult<T>>, side: { readonly drawn?: () => void; readonly undo?: () => void } = {}): Promise<T | null> => {
    if (locked) return null;
    const next = lookAfter(view.game, look, shells, op);
    if (!next.ok) {
      setError(next.error.message);
      return null;
    }
    const before = overlay;
    const mine: LookOverlay = { at: view.game.updatedAt, ...next.value };
    onOverlay(mine);
    side.drawn?.();
    setError(null);
    const r = await call(stamp()).catch(said);
    if (!r.ok) {
      onOverlay((now) => (now === mine ? before : now));
      side.undo?.();
      setError(r.error.error);
      return null;
    }
    last.current = r.value.updatedAt;
    refresh();
    return r.value;
  };

  const keep = (hudId: string): void => {
    const tweak = tweaks[hudId];
    if (tweak === undefined) return;
    let id = hudId;
    const op = (g: Game, l: GameLook): Result<Game> => {
      const t = saveTweakIn(g, l, hudId, tweak);
      if (!t.ok) return t;
      id = t.value.id;
      return ok(t.value.game);
    };
    const was = preview;
    void land(op, (expectUpdatedAt) => room.saveTweak({ slug, parentId: hudId, hud: bareHud(tweak), expectUpdatedAt }), {
      drawn: () => {
        setTweaks(({ [hudId]: _kept, ...rest }) => rest);
        setPreview({ hudId: id, screenId: sel });
      },
      undo: () => {
        setTweaks((t) => ({ ...t, [hudId]: tweak }));
        setPreview(was);
      },
    });
  };

  const asked = new Set(sent.keys());
  const answered = new Set([...sent].filter(([, x]) => through !== undefined && (x.turnId === through.turnId || x.at < through.at)).map(([k]) => k));
  const state: LookState = {
    source: look.source,
    standIn: look.standIn,
    hud: look.hud,
    art: look.art,
    pickedHud: look.pickedHud ?? null,
    pickedArt: look.pickedArt ?? null,
    tweaks,
    preview,
    asking,
    asked,
    answered,
    error,
  };
  const acts: LookActs = {
    pickHud: (id) => void land((g, l) => pickHudIn(g, l, id), (expectUpdatedAt) => room.pickHud({ slug, id, expectUpdatedAt })),
    pickArt: (id) => void land((g, l) => pickArtIn(g, l, id), (expectUpdatedAt) => room.pickArt({ slug, id, expectUpdatedAt })),
    pickMenu: (id) => void land((g, l) => pickShellIn(g, l, id), (expectUpdatedAt) => room.pickShell({ slug, id, expectUpdatedAt })),
    ask: (what) => void ask(what),
    preview: (hudId, screenId) => setPreview({ hudId, screenId }),
    tweak: (hudId, next) =>
      setTweaks((t) => {
        const { [hudId]: _was, ...rest } = t;
        return next === null ? rest : { ...rest, [hudId]: next };
      }),
    keep,
    drop: (hudId) => {
      if (preview?.hudId === hudId) setPreview(null);
      void land((g, l) => dropHudIn(g, l, hudId), (expectUpdatedAt) => room.dropHud({ slug, id: hudId, expectUpdatedAt }));
    },
    select,
  };
  return { state, acts };
}
