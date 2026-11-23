// WHAT A CHANNEL ACCOUNT STANDS AT (spark youtube-channel-fleet WP2): its channel's counts, its videos' counts and
// its Analytics totals, each read with that account's own token. Server-only by use - pipeline/publish.mts `stats`
// is its caller, and the only screen that shows the numbers reads the snapshot file, never this module's wire half.
// No `import "server-only"` mark: the CLI runs under `npx tsx` too, where the mark throws (measured 2026-11-22),
// and lib/publish/accounts.ts beside it carries none for the same reason.
//
// UNKNOWN IS NULL, NEVER 0 (the publish producer's rule, @gt/producers/publish/metrics). A channel that hides its
// subscriber count answers `hiddenSubscriberCount: true` and a `subscriberCount` of "0" - the API's own fake zero;
// a video whose owner hid its likes has no `likeCount` at all; an Analytics report with no rows is a range the
// platform has nothing for yet (its data lags about two days). Each is null here, and a reader draws a dash.
//
// THE SNAPSHOT (Director's addendum 2026-11-22, the Channels tab's source): a live `stats` read keeps the last
// channel reading per account in `<accounts root>/stats.json`, `{ [accountId]: { subscribers, views, videos, at } }`,
// written tmp + rename like accounts.json. An account never read has no key - never a row of zeros. A dry run
// writes nothing.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { parseJsonAt } from "@gt/domain/door";
import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import { accountIdSchema } from "@gt/domain/slot";

import { accountsRoot, type AccountsEnv } from "./accounts.ts";
import type { TokenProvider } from "./oauth.ts";
import { YouTubeClient, YT_API } from "./youtube.ts";

export const YT_ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports";
export const ANALYTICS_METRICS = ["views", "estimatedMinutesWatched", "averageViewDuration", "subscribersGained"] as const;

/** One account's token and the network it is spent over (a test's fake). */
export type StatsWire = { readonly token: TokenProvider; readonly fetch?: typeof fetch };

export type ChannelStats = {
  readonly channelId: string;
  readonly title: string;
  /** The channel's creation day (YYYY-MM-DD): where its lifetime Analytics range starts. */
  readonly publishedOn: string | null;
  readonly subscribers: number | null;
  readonly views: number | null;
  readonly videos: number | null;
};

export type VideoCounts = { readonly views: number | null; readonly likes: number | null; readonly comments: number | null };

export type AnalyticsTotals = { readonly [K in (typeof ANALYTICS_METRICS)[number]]: number | null };

/** A count as the API spells it (a decimal string), or null for anything that is not one. */
const count = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string" || !/^\d+$/.test(v)) return null;
  return Number(v);
};

/** GET `url` with the account's bearer; Google's own error sentence, verbatim, on a refusal. */
async function getJson(url: string, wire: StatsWire, what: string): Promise<Result<Record<string, unknown>>> {
  let res: Response;
  try {
    const access = await wire.token.getAccessToken();
    res = await (wire.fetch ?? globalThis.fetch)(url, { headers: { Authorization: `Bearer ${access}` }, redirect: "manual" });
  } catch (e) {
    return err("unavailable", `${what}: ${errorMessage(e)}`);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: unknown } };
  if (!res.ok) {
    const why = typeof json.error?.message === "string" ? json.error.message : `http ${res.status}`;
    return err(res.status === 401 ? "unauthenticated" : "unavailable", `${what} refused: ${why}`);
  }
  return ok(json);
}

/** channels.list part=statistics,snippet mine=true: the one channel the token controls. */
export async function channelStats(wire: StatsWire): Promise<Result<ChannelStats>> {
  const r = await getJson(`${YT_API}/channels?part=statistics,snippet&mine=true`, wire, "channels.list");
  if (!r.ok) return r;
  const items = Array.isArray(r.value["items"]) ? (r.value["items"] as unknown[]) : [];
  if (items.length !== 1) return err("refused", `channels.list returned ${items.length} channels for this token, not one`);
  const item = items[0] as { id?: unknown; snippet?: { title?: unknown; publishedAt?: unknown }; statistics?: Record<string, unknown> };
  const st = item.statistics ?? {};
  const published = typeof item.snippet?.publishedAt === "string" && !Number.isNaN(Date.parse(item.snippet.publishedAt)) ? new Date(item.snippet.publishedAt).toISOString().slice(0, 10) : null;
  return ok({
    channelId: typeof item.id === "string" ? item.id : "",
    title: typeof item.snippet?.title === "string" ? item.snippet.title : "",
    publishedOn: published,
    // hidden: the API still sends "0" beside the flag, which is exactly the zero this repo refuses to book
    subscribers: st["hiddenSubscriberCount"] === true ? null : count(st["subscriberCount"]),
    views: count(st["viewCount"]),
    videos: count(st["videoCount"]),
  });
}

/** videos.list part=statistics for `ids` (YouTubeClient.fetchStats, batched by 50): null where withheld. */
export async function videoStats(wire: StatsWire, ids: readonly string[]): Promise<Result<ReadonlyMap<string, VideoCounts>>> {
  try {
    const yt = new YouTubeClient({ mode: "live", tokenProvider: wire.token, ...(wire.fetch === undefined ? {} : { fetch: wire.fetch }) });
    const stats = await yt.fetchStats([...ids]);
    return ok(new Map(stats.map((s) => [s.videoId, { views: s.viewCount, likes: s.likeCount, comments: s.commentCount }])));
  } catch (e) {
    return err("unavailable", errorMessage(e));
  }
}

export const analyticsUrl = (range: { readonly startDate: string; readonly endDate: string }): string =>
  `${YT_ANALYTICS}?ids=channel==MINE&startDate=${range.startDate}&endDate=${range.endDate}&metrics=${ANALYTICS_METRICS.join(",")}`;

/** YouTube Analytics reports.query over one range, channel totals (no dimension, so at most one row). */
export async function analytics(wire: StatsWire, range: { readonly startDate: string; readonly endDate: string }): Promise<Result<AnalyticsTotals>> {
  const r = await getJson(analyticsUrl(range), wire, "reports.query");
  if (!r.ok) return r;
  const heads = Array.isArray(r.value["columnHeaders"]) ? (r.value["columnHeaders"] as { name?: unknown }[]) : [];
  const rows = Array.isArray(r.value["rows"]) ? (r.value["rows"] as unknown[][]) : [];
  const row = rows[0];
  const at = (name: string): number | null => {
    const i = heads.findIndex((h) => h.name === name);
    const v = i < 0 || row === undefined ? undefined : row[i];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };
  return ok({ views: at("views"), estimatedMinutesWatched: at("estimatedMinutesWatched"), averageViewDuration: at("averageViewDuration"), subscribersGained: at("subscribersGained") });
}

/** The two ranges the verb reads: the channel's life, and the last 28 days, both ending today (UTC). */
export function statsRanges(publishedOn: string | null, now: Date): { readonly lifetime: { startDate: string; endDate: string } | null; readonly last28: { startDate: string; endDate: string } } {
  const endDate = now.toISOString().slice(0, 10);
  const startDate = new Date(now.getTime() - 27 * 86_400_000).toISOString().slice(0, 10);
  return { lifetime: publishedOn === null ? null : { startDate: publishedOn, endDate }, last28: { startDate, endDate } };
}

/* ── the snapshot the Channels tab reads ──────────────────────────────────── */

export type ChannelSnapshot = { readonly subscribers: number | null; readonly views: number | null; readonly videos: number | null; readonly at: string };

const snapshotSchema = z.object({ subscribers: z.number().nullable(), views: z.number().nullable(), videos: z.number().nullable(), at: z.iso.datetime() }).strict();
const snapshotsSchema = z.record(accountIdSchema, snapshotSchema);

const statsFile = (env: AccountsEnv) => path.join(accountsRoot(env), "stats.json");

/** Every account's last live reading; a file never written is no readings. A corrupt one is an error, not an empty fleet. */
export async function readStatsSnapshot(env: AccountsEnv = process.env): Promise<Record<string, ChannelSnapshot>> {
  let text: string;
  try {
    text = await readFile(statsFile(env), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
  const parsed = parseJsonAt(statsFile(env), snapshotsSchema, text);
  if (!parsed.ok) throw parsed.error;
  return Object.fromEntries(Object.entries(parsed.value).flatMap(([id, snap]) => (snap === undefined ? [] : [[id, snap] as const])));
}

/** Keep `snap` as account `id`'s last reading, the others untouched. */
export async function saveStatsSnapshot(id: string, snap: ChannelSnapshot, env: AccountsEnv = process.env): Promise<void> {
  const held = await readStatsSnapshot(env);
  const file = statsFile(env);
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify({ ...held, [id]: snapshotSchema.parse(snap) }, null, 2)}\n`, "utf8");
  await rename(tmp, file);
}
