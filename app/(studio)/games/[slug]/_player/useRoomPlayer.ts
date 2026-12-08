"use client";

// WHETHER THE PLAYER IS OPEN OVER THE ROOM, AND ON WHICH SCREEN (spark games S3 P0), with the address bar saying so:
// open, the room's URL carries `?play=<screen>` (the form /games/<slug>/play?from=<screen> redirects to, so either
// link opens the player); closed, the URL is the room's on the screen the player was on. The URL is written with
// replaceState - the room stays the same page, so a re-read of the server (the feed, the backstop) keeps the player
// and its walk where they are rather than re-mounting the room.
import { useCallback, useState } from "react";

import type { WalkTo } from "./origin.ts";

/** The room's address with the player open on `screenId`. */
export const playHref = (slug: string, screenId: string): string => `/games/${encodeURIComponent(slug)}?play=${encodeURIComponent(screenId)}#${encodeURIComponent(screenId)}`;

export function useRoomPlayer(slug: string, initial: string | undefined, select: (id: string, how: "centre" | "reveal") => void): {
  readonly from: string | null;
  readonly walk: WalkTo | undefined;
  readonly open: (screenId: string, walk?: WalkTo) => void;
  readonly exit: (screenId: string) => void;
} {
  const [from, setFrom] = useState<string | null>(initial ?? null);
  const [walk, setWalk] = useState<WalkTo>();
  const open = useCallback(
    (screenId: string, by?: WalkTo): void => {
      setWalk(by);
      setFrom(screenId);
      window.history.replaceState(null, "", playHref(slug, screenId));
    },
    [slug],
  );
  const exit = useCallback(
    (screenId: string): void => {
      setFrom(null);
      window.history.replaceState(null, "", `/games/${encodeURIComponent(slug)}#${encodeURIComponent(screenId)}`);
      select(screenId, "centre");
    },
    [slug, select],
  );
  return { from, walk, open, exit };
}
