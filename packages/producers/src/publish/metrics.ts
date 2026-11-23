import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import type { MetricSnapshot, Publication } from "@gt/domain/publication";
import type { Channel } from "@gt/domain/slot";
import { paid, withDryRun } from "@gt/kernel/dryrun";
import { actorOf } from "@gt/kernel/lease";
import type { Quote } from "@gt/kernel/pricing/quote";
import { listPublicationsIn, readSlotIn } from "@gt/kernel/slots/read";
import { recordMetric } from "@gt/kernel/slots/outcome";
import type { LifetimeStats } from "./adapter.ts";
import type { PublishDeps } from "./publish.ts";

// THE METRICS PULL - v1 publisher.ts `refreshMetrics`, the worker's slower timer
// (`metrics-refresh`) and `pipeline/publish.mts metrics`. v1's rules, kept word for word where
// they are words: LIVE publications only (a dry one has nothing on any platform, so it gets no
// snapshot rather than a row of zeros), nothing pulled while publishing is dry (that would be a
// network call from a dry process), and a video the platform withheld numbers for is named in
// the note, never booked as zeros. A snapshot is a LIFETIME reading appended through the kernel
// (`recordMetric`, one `metric.snapshot` event each); totals and deltas are
// @gt/domain/publication's pure functions over them.
//
// Upgraded: the pull is a declared call through the DryRun port like the upload, so the one
// process-wide rule "no external call without a declared intent" holds here too. And grouped by
// ACCOUNT as well as channel (spark youtube-channel-fleet WP1): an upload is private, and a
// private video's statistics are visible to its own channel's token only, so one read per
// channel account - the account the publication's slot names, the legacy one when it names none.

const STATS_QUOTE: Quote = { usd: 0, basis: "estimated", note: "a statistics read is not billed; videos.list spends 1 quota unit per 50 ids" };

export type MetricsRefresh = { readonly refreshed: number; readonly note: string | null };

/** v1 metrics.ts snapshotFromStatistics: the platform reads views, likes and comments only, so
 *  the rest stays null - unmeasured, not zero. */
export function snapshotOf(publicationId: string, at: string, s: LifetimeStats): MetricSnapshot {
  return { publicationId, at, views: s.views, watchTimeS: null, avgViewDurationS: null, likes: s.likes, comments: s.comments, shares: null, subsDelta: null };
}

export async function refreshMetrics(deps: PublishDeps, now: Date): Promise<Result<MetricsRefresh>> {
  const held = deps.store.read((r) => {
    const all = listPublicationsIn(r);
    return { all, accountOf: new Map(all.map((p) => [p.id, readSlotIn(r, p.slotId)?.slot.account])) };
  });
  if (!held.ok) return held;
  const pubs = held.value.all;
  const accountOf = held.value.accountOf;
  const readable = (p: Publication): boolean => !p.dry && p.platformId !== null && deps.adapters.get(p.channel)?.stats !== undefined;
  const live = pubs.filter(readable);
  const dryCount = pubs.filter((p) => p.dry).length;
  if (live.length === 0) {
    return ok({
      refreshed: 0,
      note: pubs.length > 0 ? `no live publications (${dryCount} dry): nothing was uploaded, so there are no platform metrics` : "no publications yet",
    });
  }
  if (deps.mode.kind !== "live") return ok({ refreshed: 0, note: `${live.length} live publication(s) not refreshed: publishing is in dry mode, which makes no network call` });

  const at = now.toISOString();
  const by = actorOf(deps.holder);
  const port = withDryRun(deps.fx, deps.mode, by);
  let refreshed = 0;
  let withheld = 0;
  const unread: string[] = [];
  const groups = new Map<string, { channel: Channel; account: string | undefined; pubs: Publication[] }>();
  for (const p of live) {
    const account = accountOf.get(p.id);
    const key = JSON.stringify([p.channel, account ?? ""]);
    const g = groups.get(key) ?? { channel: p.channel, account, pubs: [] };
    g.pubs.push(p);
    groups.set(key, g);
  }
  for (const { channel, account, pubs: group } of groups.values()) {
    const stats = deps.adapters.get(channel)?.stats;
    if (stats === undefined) continue;
    const ids = group.flatMap((p) => (p.platformId === null ? [] : [p.platformId]));
    const read = await port.effects.call(
      `${channel}.stats`,
      // A throwing adapter answers as a refusal would (./adapter.ts: the outcome is data).
      paid({ provider: channel, model: "stats", usage: {}, quote: STATS_QUOTE, payload: { ids, ...(account === undefined ? {} : { account }) }, subject: { kind: "channel", id: channel } }, () =>
        stats(ids, account).catch((e: unknown): Result<readonly LifetimeStats[]> => err("unavailable", errorMessage(e))),
      ),
    );
    // One account that cannot read (revoked, never connected) must not stall the fleet's other
    // channels: its sentence goes in the note. The legacy account keeps v1's rule - its failure is the refresh's.
    if (!read.ok && account !== undefined) {
      unread.push(`${account}: ${read.error.message}`);
      continue;
    }
    if (!read.ok) return read;
    const byId = new Map(group.map((p) => [p.platformId, p]));
    for (const s of read.value) {
      const pub = byId.get(s.platformId);
      if (pub === undefined) continue;
      if (s.views === null) withheld++;
      const put = recordMetric(deps.store, snapshotOf(pub.id, at, s), by);
      if (!put.ok) return put;
      refreshed++;
    }
  }
  const notes = [...(withheld > 0 ? [`${withheld} video(s) returned no statistics (deleted or not visible to this token)`] : []), ...unread];
  return ok({ refreshed, note: notes.length > 0 ? notes.join("; ") : null });
}
