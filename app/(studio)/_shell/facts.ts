// THE HEADER'S NUMBERS, as pure functions over what the server read: which pile is NEXT, and
// what the last 24 hours cost. NEXT is the Floor's amber ring; the Scout header's NEXT is the
// same rule over the scout's own piles (nextScoutPile), so the two can never disagree on order.
//
// NEXT is the oldest pile still waiting on the operator (a pile with something pending), by
// the instant v1 recorded it became ready. A pile v1 gave no instant to is drawn after every
// dated one - its age is unknown, and "unknown" is not "oldest". Ties fall to the Floor's lane
// order, then source and id, so two renders of the same piles always name the same NEXT.
//
// Client-safe: types only from lib/ (erased) and @gt/domain.

import type { Event } from "@gt/domain/event";
import type { MediaLane } from "@gt/domain/lane";
import type { Spend } from "@gt/ui/components/header/header.ts";

import type { WeirItem } from "../../../lib/ledger/v1/types.ts";
import { costOf, isEcho } from "../ledger/_ledger/vocab.ts";

const LANE_RANK: { readonly [L in MediaLane]: number } = { image: 0, article: 1, audio: 2, video: 3 };

const sinceMs = (w: Pick<WeirItem, "since">): number => {
  const t = w.since === undefined ? Number.NaN : Date.parse(w.since);
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
};

/** The order piles are drawn and chosen in: oldest first, undated last, then lane, source, id. */
export function pileOrder(a: WeirItem, b: WeirItem): number {
  const ta = sinceMs(a);
  const tb = sinceMs(b);
  if (ta !== tb) return ta < tb ? -1 : 1;
  return LANE_RANK[a.media] - LANE_RANK[b.media] || a.source.localeCompare(b.source) || a.id.localeCompare(b.id);
}

/** The oldest pile with anything pending, or null when the weir is clear. */
export function nextPile(weir: readonly WeirItem[]): WeirItem | null {
  return [...weir].filter((w) => w.pending > 0).sort(pileOrder)[0] ?? null;
}

/**
 * The pile sources that are the scout's: a night of either wing (a muse night's pile is source
 * `scout` too, id `muse:<night>`) and a seed batch. The same set as scout/_scout/ScoutHead.tsx
 * isScoutPacket, read here off the pile rather than the packet.
 */
export const SCOUT_PILE_SOURCES: ReadonlySet<string> = new Set(["scout", "seeds"]);

/** The oldest scout pile with anything pending (the Scout header's NEXT), or null. */
export function nextScoutPile(weir: readonly WeirItem[]): WeirItem | null {
  return nextPile(weir.filter((w) => SCOUT_PILE_SOURCES.has(w.source)));
}

/** The priced acts' sum, split by where each figure came from: the Ledger's own sum (ledger/_ledger/vocab.ts
 *  costOf over the acts that are not echoes), so the header and the Ledger it links to count one dollar once. */
export function spendOf(events: readonly (Pick<Event, "cost"> & Partial<Pick<Event, "type">>)[], capped: boolean): Spend {
  const { total, bySrc, priced } = costOf(events.filter((e) => !isEcho(e)));
  return { total, bySrc, priced, capped };
}
