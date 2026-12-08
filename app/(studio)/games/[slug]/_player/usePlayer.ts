"use client";

// THE GAME'S PLAYER IN THE ROOM (spark game-engine WP-B2): one @gt/player per opening, with the room's addresses for its
// media and the stylesheet the owner picked. The WHOLE game opens on its title and keeps saves in this browser, as a
// player's copy does; a play from a screen is a TEST: its saves and what it saw go with the page, and only the
// preferences, which are the person's, are kept.
//
// The room reads the game again while it is played (the feed, an agent's edit). The player is told and stays; its media
// resolver is one function for its whole life, reading the room's latest addresses, because a new one would start the
// sound over.
import { useCallback, useEffect, useRef, useState } from "react";

import { warmWith } from "@gt/player/components/GamePlayer.tsx";
import type { MediaResolver } from "@gt/player/media";
import { Player } from "@gt/player/player";
import { browserStore, testStore } from "@gt/player/state/store";

import type { RoomView } from "../../_port/types.ts";
import { readShellAction } from "../_actions/acts.ts";
import type { Origin } from "./origin.ts";

type Addresses = { readonly pictures: ReadonlyMap<string, string>; readonly real: boolean };
const addressesOf = (v: RoomView): Addresses => ({
  pictures: new Map(v.screens.flatMap((s) => s.variants.flatMap((x) => (x.picture.url === undefined ? [] : [[x.picture.sha, x.picture.url] as const])))),
  real: v.side === "real",
});

/** The blob route's grid widths (app/api/blob). */
const WIDTHS = [320, 640, 1280] as const;

export type Sheet = { readonly css?: string; readonly failed?: string };

export function usePlayer(view: RoomView, origin: Origin | undefined): { readonly player: Player; readonly media: MediaResolver; /** Absent while it is read. */ readonly sheet?: Sheet } {
  const at = useRef<Addresses>(addressesOf(view));
  useEffect(() => {
    at.current = addressesOf(view);
  }, [view]);
  const media: MediaResolver = useCallback((sha, kind, width) => {
    if (kind === "picture") {
      const url = at.current.pictures.get(sha);
      const w = width === undefined ? undefined : WIDTHS.find((x) => x >= width);
      return url === undefined || w === undefined ? url : `${url}&w=${w}`;
    }
    if (!at.current.real || !/^[0-9a-f]{64}$/.test(sha)) return undefined;
    return kind === "portrait" || kind === "ornament" ? `/api/blob/${sha}?type=image/png` : `/api/blob/${sha}`;
  }, []);
  const [player] = useState(() => new Player({ game: view.game, store: origin === undefined ? browserStore() : testStore(browserStore()), warm: (sha) => warmWith(media)(sha), ...(origin === undefined ? {} : { from: origin.play }) }));
  useEffect(() => player.setGame(view.game), [player, view.game]);

  const slug = view.game.slug;
  const id = view.shells.picked;
  const [read, setRead] = useState<{ readonly id: string; readonly sheet: Sheet }>();
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    const put = (sheet: Sheet): void => (live ? setRead({ id, sheet }) : undefined);
    readShellAction({ slug, id }).then(
      (r) => put(r.ok ? { css: r.value.css } : { failed: r.error.error }),
      (e: unknown) => put({ failed: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [slug, id]);
  const sheet = id === undefined ? {} : read?.id === id ? read.sheet : undefined;
  return { player, media, ...(sheet === undefined ? {} : { sheet }) };
}
