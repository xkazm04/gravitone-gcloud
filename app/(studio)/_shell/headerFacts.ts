import "server-only";

import { cache } from "react";

import type { Event } from "@gt/domain/event";
import type { Spend } from "@gt/ui/components/header/header.ts";
import { eventsAfter, queryEvents, type TimeCursor } from "@gt/kernel/events-query";

import { kernel } from "../../../lib/kernelStore.ts";
import { serverProduce } from "../projects/_port/port.ts";
import { needsCount, type NeedsCount } from "../projects/runs/_runs/needs.ts";
import { nextScoutPile, SCOUT_PILE_SOURCES, spendOf } from "./facts.ts";
import { liveRead } from "./live.ts";
import { packetIdOf } from "./links.ts";

// THE HEADERS' FACTS, read on the server (prototype shell.js `header({next, spend})`):
//
//   spend  every priced act in the last 24 hours, drawn by the studio header on every (studio)
//          page AND by the Scout header. It is the Ledger's figure: the acts are read by TYPE
//          (SPEND_TYPES - the kernel meter's `spend.booked` / `spend.settled` and the suno
//          `receipt.settled`) and summed by the Ledger's own `costOf` over `isEcho`
//          (ledger/_ledger/vocab.ts, imported, one implementation), so a dollar is counted once and
//          the chip equals the Ledger's COST. The v1 projection's `spend.book` is an echo of a
//          booking the meter already holds, and is not read. KNOWN UNDERCOUNT, the Ledger's too: a
//          v1 call made outside a kernel job is booked only as a `spend.book` row, so it is in
//          neither sum. Read by time, paged; past SPEND_PAGES pages the sum is a floor.
//          React's request cache makes the second header in one render take the first's read.
//   next   the Scout header's NEXT (spark scout-storyboards WP2): the oldest scout or seeds pile
//          waiting on the operator (./facts.ts nextScoutPile) and the packet it opens as; the
//          Scout header links it to that packet on its Runs tab (ScoutHead.tsx runFor). Until 2026-10-24 the studio header carried a NEXT over every source and a
//          ledger +N; the operator moved the one into the Scout header and dropped the other
//          (the Ledger is in the nav). So the studio header no longer walks v1 (liveRead) at
//          all - only the Scout header and the Floor do.
//   needs  the jobs that need the operator (failed + interrupted, Runs' one definition:
//          ../projects/runs/_runs/needs.ts), counted over the produce port's jobs - the kernel's
//          jobs table on the real side, the fixture universe on the fixture side: the same rows
//          Runs draws as its kernel bars. v1's live work (an interrupted mv or article run) is
//          NOT counted: reading it is the v1 walk this header gave up, so Runs' rose total can
//          be higher than the chip by exactly those. With it, the ledger's head, so the chip's
//          own stream (./FailedSlot.tsx) resumes from the seq the count was read at.
//
// A store that cannot be read gives null for what it would have said - the chip shows the
// failure, never a $0 that reads as "nothing was spent", and never an absent NEXT that reads as
// "nothing is waiting" when the scout's own stores could not be read.

const DAY_MS = 86_400_000;
const PAGE = 1000;
export const SPEND_PAGES = 5;
/** The acts the Ledger counts as spend (vocab.ts: every other priced act is an echo of one of these). */
export const SPEND_TYPES = ["spend.booked", "spend.settled", "receipt.settled"];

export type SpendFacts = {
  readonly spend: Spend | null;
  /** What could not be read, in the store's own words. */
  readonly problems: readonly string[];
};

/** A pile the Scout header names: what HeaderChips' NextButton draws, with the packet in place of the address. */
export type ScoutNext = { readonly title: string; readonly count: number; readonly packetId: string };

export type ScoutHeaderFacts = SpendFacts & {
  readonly next: ScoutNext | null;
  /** The scout's own pile sources that could not be read: a null `next` is then unknown, not clear. */
  readonly nextProblems: readonly string[];
};

/** The last 24 hours' priced acts (the Ledger's family), as of `now`. */
export function readSpend(now: number): SpendFacts {
  const k = kernel();
  if (!k.ok) return { spend: null, problems: [`kernel: ${k.error.message}`] };
  const store = k.value.store;
  const events: Event[] = [];
  let cursor: TimeCursor | undefined;
  let capped = false;
  for (let i = 0; i < SPEND_PAGES; i++) {
    const page = queryEvents(store, { type: SPEND_TYPES, since: new Date(now - DAY_MS).toISOString(), by: "time", order: "desc", limit: PAGE, ...(cursor === undefined ? {} : { cursor }) });
    if (!page.ok) return { spend: null, problems: [`ledger: ${page.error.message}`] };
    events.push(...page.value.events);
    cursor = page.value.cursor;
    capped = page.value.capped;
    if (!capped || cursor === undefined) break;
  }
  return { spend: spendOf(events, capped), problems: [] };
}

/** The studio header's facts: the spend, read once per request. */
export const headerFacts: () => Promise<SpendFacts> = cache(async () => readSpend(Date.now()));

export type NeedsFacts = {
  /** null: the count could not be read, and `problems` says why. */
  readonly needs: NeedsCount | null;
  readonly problems: readonly string[];
  /** The ledger's seq at the read, or null when the kernel could not be read (no stream then). */
  readonly head: number | null;
};

/** The jobs that need the operator, from the produce port's jobs (no v1 store is opened). */
export function readNeeds(): NeedsFacts {
  const k = kernel();
  const page = k.ok ? eventsAfter(k.value.store, 0, 1) : null;
  const head = page?.ok === true ? page.value.head : null;
  const jobs = serverProduce().listJobs();
  if (!jobs.ok) return { needs: null, problems: [`jobs: ${jobs.error.message}`], head };
  return { needs: needsCount(jobs.value), problems: [], head };
}

/** The studio header's needs count, read once per request. */
export const needsFacts: () => Promise<NeedsFacts> = cache(async () => readNeeds());

/** The Scout header's facts: the same spend, and the next scout pile. */
export async function scoutHeaderFacts(): Promise<ScoutHeaderFacts> {
  const [spend, read] = await Promise.all([headerFacts(), liveRead()]);
  const n = nextScoutPile(read.weir);
  const next = n === null ? null : { title: n.title, count: n.pending, packetId: n.packetId ?? packetIdOf(n.source, n.id) };
  const nextProblems = read.failures.filter((f) => SCOUT_PILE_SOURCES.has(f.source)).map((f) => `${f.source}: ${f.error}`);
  return { ...spend, next, nextProblems };
}
