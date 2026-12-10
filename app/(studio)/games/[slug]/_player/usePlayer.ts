"use client";

// THE GAME'S PLAYER IN THE ROOM (spark game-engine WP-B2): one @gt/player per opening, with the room's addresses for its
// media and the stylesheet the owner picked. The WHOLE game opens on its title and keeps saves in this browser, as a
// player's copy does; a play from a screen is a TEST: its saves and what it saw go with the page, and only the
// preferences, which are the person's, are kept.
//
// The room reads the game again while it is played (the feed, an agent's edit). The player is told and stays; its media
// resolver is one function for its whole life, reading the room's latest addresses, because a new one would start the
// sound over.
import { useEffect, useState } from "react";

import { warmWith } from "@gt/player/components/GamePlayer.tsx";
import type { MediaResolver } from "@gt/player/media";
import { Player, type PlayerOptions } from "@gt/player/player";
import { browserStore } from "@gt/player/state/store";

import type { RoomView } from "../../_port/types.ts";
import type { RoomActs } from "../_room/acts.ts";
import type { Origin } from "./origin.ts";
import { storeFor } from "./sandbox.ts";

type Addresses = { readonly pictures: ReadonlyMap<string, string | undefined>; readonly real: boolean };
/** Every drawn variant by its sha; one whose bytes are not here is held with no address, so it stays absent. */
const addressesOf = (v: RoomView): Addresses => ({
  pictures: new Map(v.screens.flatMap((s) => s.variants.map((x) => [x.picture.sha, x.picture.url] as const))),
  real: v.side === "real",
});

/** The blob route's grid widths (app/api/blob). */
const WIDTHS = [320, 640, 1280] as const;

/** One resolver for a player's whole life, and the way to tell it the room was read again. */
function addressBook(first: RoomView): { readonly media: MediaResolver; readonly follow: (v: RoomView) => void } {
  let at = addressesOf(first);
  return {
    follow: (v) => {
      at = addressesOf(v);
    },
    media: (sha, kind, width) => {
      const blob = at.real && /^[0-9a-f]{64}$/.test(sha);
      if (kind === "picture") {
        // A screen's variant by the room's address; any other picture (a place's plate, a live scene's painted moment) by
        // the blob route, as an image.
        const url = at.pictures.has(sha) ? at.pictures.get(sha) : blob ? `/api/blob/${sha}?type=image/png` : undefined;
        const w = width === undefined ? undefined : WIDTHS.find((x) => x >= width);
        return url === undefined || w === undefined ? url : `${url}&w=${w}`;
      }
      if (!blob) return undefined;
      return kind === "portrait" || kind === "ornament" ? `/api/blob/${sha}?type=image/png` : `/api/blob/${sha}`;
    },
  };
}
function opened(view: RoomView, origin: Origin | undefined, asIf: boolean, runs: PlayerOptions["runs"]) {
  const book = addressBook(view);
  const player = new Player({ game: view.game, store: storeFor(origin, asIf, browserStore), warm: warmWith(book.media), ...(origin === undefined ? {} : { from: origin.play }), ...(runs === undefined ? {} : { runs }) });
  return { ...book, player };
}

export type Sheet = { readonly css?: string; readonly failed?: string };

/** `runs`: a live run read back, for a save that stands on its scenes (spark dating-sim). */
export function usePlayer(view: RoomView, origin: Origin | undefined, readShell: RoomActs["readShell"], asIf = false, runs?: PlayerOptions["runs"]): { readonly player: Player; readonly media: MediaResolver; /** Absent while it is read. */ readonly sheet?: Sheet } {
  const [{ player, media, follow }] = useState(() => opened(view, origin, asIf, runs));
  useEffect(() => follow(view), [follow, view]);
  useEffect(() => player.setGame(view.game), [player, view.game]);

  const slug = view.game.slug;
  const id = view.shells.picked;
  const [read, setRead] = useState<{ readonly id: string; readonly sheet: Sheet }>();
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    const put = (sheet: Sheet): void => (live ? setRead({ id, sheet }) : undefined);
    readShell({ slug, id }).then(
      (r) => put(r.ok ? { css: r.value.css } : { failed: r.error.error }),
      (e: unknown) => put({ failed: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [slug, id, readShell]);
  const sheet = id === undefined ? {} : read?.id === id ? read.sheet : undefined;
  return { player, media, ...(sheet === undefined ? {} : { sheet }) };
}
