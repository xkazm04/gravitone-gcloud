"use client";

// WHERE THE DESK'S DATA COMES FROM: the server's view and acts as handed down, or - on a development build,
// under `?fixture=<state>` - ./fixture.ts's stand-ins. Either way the desk sees one shape: a view, the acts,
// a sender for the two file routes, a re-read, and a way to open a cover. While the cover's brief is queued or
// running, or its job queued or rendering, the view is re-read once a minute (COVER_POLL_MS, router.refresh) and
// again when the tab comes back into view; nothing in flight, no timer.
//
// A cover made from a link is opened with its brief's receipt already asked (cover from a link, WP-C): `briefOnOpen`
// names that cover until the desk has asked once, so the one Confirm left is the receipt's.
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import type { CoverDeskView } from "@gt/domain/cover";

import { startHref } from "../../studio/url.ts";
import { COVER_POLL_MS, type CoverActs } from "../contract.ts";
import { inFlight } from "./brief/brief.ts";
import { markRead } from "./brief/readClock.ts";
import { FIXTURE_STATES, useFixture, type FixtureState } from "./fixture.ts";
import { routeSender, type Sender } from "./send.ts";

export type Desk = {
  readonly view: CoverDeskView | null;
  readonly acts: CoverActs;
  readonly sender: Sender;
  readonly refresh: () => void;
  /** Open a cover (undefined: a new one). */
  readonly open: (id: string | undefined) => void;
  readonly hrefOf: (id: string | undefined) => string;
  readonly fixture: FixtureState | null;
  /** The cover whose brief receipt is asked the moment it opens (a link's cover), until `briefAsked`. */
  readonly briefOnOpen: string | null;
  readonly openWithBrief: (id: string) => void;
  readonly briefAsked: () => void;
};

function fixtureOf(raw: string | null): FixtureState | null {
  if (process.env.NODE_ENV === "production") return null;
  return FIXTURE_STATES.find((s) => s === raw) ?? null;
}

/** `hostPolls`: something above the desk already re-reads the page while it is open (compose's live host). */
export function useDesk(view: CoverDeskView, acts: CoverActs, hostPolls = false): Desk {
  const router = useRouter();
  const q = useSearchParams();
  const fixture = fixtureOf(q.get("fixture"));
  const fx = useFixture(fixture ?? "empty");

  // Spark audio-compose-unify S2: the desk is Compose's cover start; its one address is the start's (the page
  // redirects the old `?s=cover` there), so opening a cover never leaves compose.
  const hrefOf = useCallback(
    (id: string | undefined): string => {
      const p: Record<string, string> = {};
      if (fixture !== null) p["fixture"] = fixture;
      if (id !== undefined) p["cover"] = id;
      else if (fixture === null) p["cover"] = "new";
      return startHref("cover", p);
    },
    [fixture],
  );

  // Stable across renders (the fixture's own re-read is), so the minute's interval is not restarted by a render.
  const fxRefresh = fx.refresh;
  const refresh = useCallback(() => {
    markRead();
    if (fixture !== null) fxRefresh();
    else router.refresh();
  }, [fixture, fxRefresh, router]);

  const open = useCallback(
    (id: string | undefined) => {
      if (fixture !== null) fx.select(id);
      router.push(hrefOf(id), { scroll: false });
    },
    [fixture, fx, router, hrefOf],
  );

  // `?cover=new` asks for the upload: the server's read answers its newest cover for an id it does not hold.
  const asked = q.get("cover");
  const shown: CoverDeskView | null = fixture !== null ? fx.view : asked === "new" ? { covers: view.covers } : view;
  const working = inFlight(shown?.current?.record);
  // Under compose's live conversation the studio host already re-reads the page (the ledger's feed and its 20 s
  // backstop, ../../studio/_host/StudioHost.tsx), so the desk's own minute would be a second poll of the same render:
  // it runs only when nothing above it re-reads (and always for the fixture, which only the desk can move). The
  // brief's age is then measured from each new server view, the moment the record could have moved.
  const own = fixture !== null || !hostPolls;
  useEffect(() => {
    if (!own) markRead();
  }, [own, view]);
  useEffect(() => {
    if (!working || !own) return;
    const t = setInterval(refresh, COVER_POLL_MS);
    const back = (): void => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [working, own, refresh]);

  const [briefOnOpen, setBriefOnOpen] = useState<string | null>(null);
  const openWithBrief = useCallback(
    (id: string) => {
      setBriefOnOpen(id);
      open(id);
    },
    [open],
  );
  const briefAsked = useCallback(() => setBriefOnOpen(null), []);

  return { view: shown, acts: fixture !== null ? fx.acts : acts, sender: fixture !== null ? fx.sender : routeSender, refresh, open, hrefOf, fixture, briefOnOpen, openWithBrief, briefAsked };
}
