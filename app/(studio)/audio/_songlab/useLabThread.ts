"use client";

// THE LAB'S THREAD, LIVE (spark audio-compose-unify S3): the drawer reads the lab session through its own Server
// Action, never router.refresh() - a refresh re-reads the whole knockout desk (draws, brackets, votes, jobs) for a
// line of chat. The ledger's feed (../../_shell/liveFeed.ts openFeed, the `audio.lab` family: say, turn, keep, drop)
// is the advice to read again; a 3 s backstop reads while a direction waits for its answer (the feed carries the
// agent's turn; the backstop is for a dropped stream). The fixture side has no ledger: its thread is read after a
// press only.
//
// The page's own read stays the truth it was: a read the drawer made is kept only against the page read it was made
// over, so the next server render (after a keep, a vote) replaces it without an effect copying props into state.
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

import { usePollBackstop } from "@gt/ui/freshness/useFreshness";

import type { ActionResult } from "../../../_server/actionCore.ts";
import { openFeed } from "../../_shell/liveFeed.ts";
import type { LabThreadView } from "./_port/port.ts";

/** The lab relay's event family (@gt/domain/audio.yue2.lab LAB_*_EVENT). */
export const LAB_FAMILY = "audio.lab";
export const LAB_PENDING_POLL_MS = 3_000;

export type LabThreadOptions = {
  /** The live side: the feed is opened from `seq`. */
  readonly live: boolean;
  readonly seq: number | undefined;
  readonly read: () => Promise<ActionResult<LabThreadView>>;
};

export type LabThread = {
  readonly view: LabThreadView;
  /** The last read's refusal, verbatim. */
  readonly error: string | null;
  readonly reread: () => Promise<void>;
};

export function useLabThread(page: LabThreadView, { live, seq, read }: LabThreadOptions): LabThread {
  const [got, setGot] = useState<{ readonly over: LabThreadView; readonly view: LabThreadView } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const view = got !== null && got.over === page ? got.view : page;

  const reread = useCallback(async (): Promise<void> => {
    const r = await read();
    if (!r.ok) {
      setError(r.error.error);
      return;
    }
    setError(null);
    setGot({ over: page, view: r.value });
  }, [page, read]);

  // The feed opens once, from the seq the first render was at; the refresh handler is an effect event so a new
  // action identity (every server render hands a fresh one) does not reopen the stream.
  const heard = useEffectEvent(() => void reread());
  const from = useRef(seq);
  useEffect(() => {
    const at = from.current;
    return live && at !== undefined ? openFeed({ head: at, families: [LAB_FAMILY], refresh: () => heard(), fail: () => undefined }) : undefined;
  }, [live]);

  usePollBackstop(reread, LAB_PENDING_POLL_MS, live && view.waiting !== null);
  return { view, error, reread };
}
