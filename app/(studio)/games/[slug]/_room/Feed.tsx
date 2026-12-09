"use client";

// THE ROOM STAYS CURRENT (spark games S2 WP6a), the audio studio's rule (../../../audio/studio/_host/StudioHost.tsx):
// the page rendered at ledger seq `head`; the app's feed (../../../_shell/liveFeed.ts) hears a newer event of the
// families the room reads - a job moving, the relay's say and turn, a casting round or a mark, an ask recorded - and re-reads the server, so a
// take or a picture a job lands, and the agent's answer, appear with no reload. A slow backstop also re-reads (quicker
// while a say or a job waits), because presence and the agent's game.json writes move without a ledger event of their
// own. The fixture side has no ledger to hear.
import { useEffect, useRef } from "react";

import { usePollBackstop } from "@gt/ui/freshness/useFreshness";

import { BACKSTOP_MS, COALESCE_MS, openFeed } from "../../../_shell/liveFeed.ts";
import { useLive, useRoom } from "./RoomContext.tsx";
import { isOpen } from "./jobs.ts";

const FAMILIES = ["job", "games", "game", "voice"] as const;

export function Feed() {
  const { refresh } = useRoom();
  const live = useLive();
  const on = live.side === "real";
  const first = useRef(live.head);
  useEffect(() => (on ? openFeed({ head: first.current, refresh, fail: () => undefined, families: FAMILIES }) : undefined), [on, refresh]);
  // A say waits fast only while an agent can answer it; with no agent token it waits for nobody.
  const casting = Object.values(live.casting).some((c) => c.job?.state === "queued" || c.job?.state === "running" || (c.making !== undefined && isOpen(c.making.state)));
  const busy = casting || (live.waiting && live.presence !== "none") || live.jobs.some((j) => isOpen(j.state)) || Object.values(live.rounds).some((r) => isOpen(r.state) || (r.pick !== undefined && isOpen(r.pick.state)));
  usePollBackstop(refresh, busy ? COALESCE_MS * 2 : BACKSTOP_MS, on);
  return null;
}
