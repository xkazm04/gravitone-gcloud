import "server-only";

// WHAT EACH CHANNEL CAN DO ON THIS DEPLOYMENT, NOW - the real side's readiness, from the seams
// that know: lib/publish/channels.ts channelReadiness (env presence by name, PUBLISH_MODE, the
// deployment posture) and WIRED_CHANNELS (the channels an adapter exists for; `blog` is always
// wired - its slot goes out by the article approve's act), plus what the store says:
//   standing  @gt/producers/publish/standing (L62): a channel's publish attempts from the ledger -
//             when it last went out, and a failure still standing with how many in a row
//             (outbound-notifications channel-health-tracking). A failure of this machine's (a
//             dead claimant) is not the channel's and is not counted there.
//   the tick  @gt/producers/publish/timers timerStatusIn (L62): when the worker's publish timer
//             last ticked, when it is next due, and a failure still standing - read, never
//             written, and said plainly when nothing runs it.
// `windowMs` (PUBLISH_MISSED_MIN) is the missed window a move is checked against. A PUBLISH_MODE
// typo is a refusal in its own words, never read as either mode (v1 publishModeFromEnv's rule).
//
// THE ACCOUNTS (spark youtube-channel-fleet WP2b): the youtube row carries the channel's accounts
// from lib/publish/accounts.ts, each with its last stats reading (lib/publish/stats.ts
// readStatsSnapshot, the file `publish.mts stats` writes). An empty registry adds no key, so a
// deployment with no fleet draws the row it always drew. A registry or snapshot that cannot be
// read is a Problem in its own sentence, never a throw and never an empty fleet: a corrupt
// stats.json still lists the accounts, with every count unknown.
//
// GRAVITONE_DRY_ONLY=1 (the kernel's dry run, packages/kernel/src/dryrun.ts) holds every channel
// dry whatever PUBLISH_MODE asks: the one switch that means "nothing here spends or sends".

import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import { CHANNELS, type Channel } from "@gt/domain/slot";
import { pidAlive, processHolder } from "@gt/kernel/lease";
import type { SlotRow } from "@gt/kernel/slots/schema";
import type { Reader } from "@gt/kernel/store";
import { standingIn, type Standing } from "@gt/producers/publish/standing";
import { PUBLISH_TICK, timerStatusIn } from "@gt/producers/publish/timers";
import type { AccountReady, ChannelReady, PublishTick } from "@gt/ui/components/floor/schedule.ts";

import { listAccounts, type AccountsEnv } from "../../../../lib/publish/accounts.ts";
import { channelReadiness, missedWindowMs, WIRED_CHANNELS } from "../../../../lib/publish/channels.ts";
import { readStatsSnapshot, type ChannelSnapshot } from "../../../../lib/publish/stats.ts";
import type { CalendarFacts, Problem } from "./contract.ts";

/** What a readiness row names to check a channel by hand (the fixture side names the same). */
export const PUBLISH_CLI = "npx tsx pipeline/publish.mts channels --json";
export const ARTICLE_CLI = "node pipeline/article.mts status";

export type Readiness = CalendarFacts & {
  readonly wired: ReadonlySet<Channel>;
  readonly windowMs: number;
};

/** What the store says beside the env: each channel's standing and the publish timer. */
export type StoreFacts = { readonly standing: ReadonlyMap<string, Standing>; readonly tick: PublishTick | null };

export const NO_STORE_FACTS: StoreFacts = { standing: new Map(), tick: null };

/** Read inside one read transaction (the caller's), never a write. */
export function storeFactsIn(r: Reader): StoreFacts {
  const standing = new Map<string, Standing>(CHANNELS.map((c) => [c, standingIn(r, c)]));
  const t = timerStatusIn(r, PUBLISH_TICK, processHolder(), pidAlive);
  const tick: PublishTick = {
    running: t.holder !== undefined && !t.stale,
    lastRunAt: t.lastRunAt,
    nextDueAt: t.nextDueAt,
    ...(t.failing === null ? {} : { failing: { since: t.failing.since, error: t.failing.error } }),
  };
  return { standing, tick };
}

/** A channel's standing as the readiness row draws it: out, and a failure only while it stands. */
export function standingWords(s: Standing | undefined): Pick<ChannelReady, "lastOut" | "lastFailure"> {
  if (s === undefined) return {};
  const failing = s.failuresSinceSuccess > 0 && s.lastError !== null && s.lastAttemptAt !== null;
  return {
    ...(s.lastSuccessAt === null ? {} : { lastOut: s.lastSuccessAt }),
    ...(failing ? { lastFailure: { at: s.lastAttemptAt ?? "", error: s.lastError ?? "", inARow: s.failuresSinceSuccess, ...(s.truncated ? { atLeast: true } : {}) } } : {}),
  };
}

/** The accounts the youtube row draws, and what could not be read, in its own words. */
export type AccountFacts = { readonly accounts: readonly AccountReady[]; readonly problem?: Problem };

export const ACCOUNTS_SOURCE = "youtube accounts";

export async function accountFactsOf(env: AccountsEnv = process.env): Promise<AccountFacts> {
  const rows = listAccounts(env);
  if (!rows.ok) return { accounts: [], problem: { source: ACCOUNTS_SOURCE, error: rows.error.message } };
  if (rows.value.length === 0) return { accounts: [] };
  let snaps: Record<string, ChannelSnapshot> = {};
  let problem: Problem | undefined;
  try {
    snaps = await readStatsSnapshot(env);
  } catch (e) {
    problem = { source: ACCOUNTS_SOURCE, error: errorMessage(e) };
  }
  const accounts = rows.value.map((a): AccountReady => {
    const snap = snaps[a.id];
    return {
      id: a.id,
      handle: a.handle,
      ...(a.title === undefined ? {} : { title: a.title }),
      standing: a.status,
      subscribers: snap?.subscribers ?? null,
      views: snap?.views ?? null,
      videos: snap?.videos ?? null,
      ...(snap === undefined ? {} : { statsAt: snap.at }),
    };
  });
  return problem === undefined ? { accounts } : { accounts, problem };
}

/** The channel the calendar last scheduled on (newest created, blog aside: no form makes one). */
export function lastChannelOf(rows: readonly SlotRow[]): string | null {
  let best: SlotRow | undefined;
  for (const r of rows) if (r.slot.channel !== "blog" && (best === undefined || r.createdAt > best.createdAt)) best = r;
  return best?.slot.channel ?? null;
}

export function readinessOf(rows: readonly SlotRow[], store: StoreFacts, env: NodeJS.ProcessEnv = process.env, accounts: readonly AccountReady[] = []): Result<Readiness> {
  let seam: ReturnType<typeof channelReadiness>;
  let windowMs: number;
  try {
    seam = channelReadiness(env);
    windowMs = missedWindowMs(env);
  } catch (e) {
    return err("invalid", errorMessage(e), { cause: e });
  }
  const dryOnly = env["GRAVITONE_DRY_ONLY"] === "1";
  const channels: ChannelReady[] = seam.channels.map((c) => {
    const state = c.status === "live" && dryOnly ? "dry" : c.status;
    return { channel: c.id, state, env: c.env, ...(c.note === undefined ? {} : { note: c.note }), command: PUBLISH_CLI, ...standingWords(store.standing.get(c.id)), ...(c.id === "youtube" && accounts.length > 0 ? { accounts } : {}) };
  });
  channels.push({ channel: "blog", state: "act", env: [], command: ARTICLE_CLI, ...standingWords(store.standing.get("blog")) });
  const wired = new Set<Channel>([...WIRED_CHANNELS, "blog"]);
  const mode = channels.some((c) => c.state === "live") ? "live" : "dry";
  return ok({ channels, mode, lastChannel: lastChannelOf(rows), ...(store.tick === null ? {} : { tick: store.tick }), wired, windowMs });
}
