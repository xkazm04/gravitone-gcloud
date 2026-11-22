import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { bannerProblem, mergeBranding, setBanner, setChannel } from "../../lib/publish/manage.ts";
import type { TokenProvider } from "../../lib/publish/oauth.ts";
import { analytics, channelStats, readStatsSnapshot, saveStatsSnapshot, statsRanges, videoStats } from "../../lib/publish/stats.ts";

// A CHANNEL ACCOUNT'S STATS AND FACE (spark youtube-channel-fleet WP2), over a fake fetch that answers what
// Google answers. The two properties pinned: an unknown number is null, never 0 (a hidden subscriber count, a
// withheld like count, an Analytics range with no rows), and a branding write sends the WHOLE part it read with
// only the named fields changed - channels.update deletes whatever it is not sent.

const dir = mkdtempSync(path.join(tmpdir(), "gt-yt-fleet-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const token: TokenProvider = { getAccessToken: () => Promise.resolve("access-1") };
const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

type Call = { method: string; url: string; auth: string | null; body: unknown };
/** A fetch that answers each request with the first route whose url fragment matches. */
function google(routes: [string, unknown, number?][]) {
  const calls: Call[] = [];
  const f = (async (u: RequestInfo | URL, init?: RequestInit) => {
    const url = String(u);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body === undefined ? undefined : `<${(init.body as Uint8Array).length} bytes>`;
    calls.push({ method: init?.method ?? "GET", url, auth: new Headers(init?.headers).get("authorization"), body });
    const hit = routes.find(([frag]) => url.includes(frag));
    if (hit === undefined) return new Response(JSON.stringify({ error: { message: `no route for ${url}` } }), { status: 404 });
    return new Response(JSON.stringify(hit[1]), { status: hit[2] ?? 200 });
  }) as typeof fetch;
  return { f, calls };
}

describe("stats: null, never 0", () => {
  it("a hidden subscriber count is null though the API sends '0' beside the flag; the counts that are there are numbers", async () => {
    const { f, calls } = google([["/channels?part=statistics,snippet&mine=true", { items: [{ id: "UCtest", snippet: { title: "Gravitone test", publishedAt: "2026-11-01T08:00:00Z" }, statistics: { hiddenSubscriberCount: true, subscriberCount: "0", viewCount: "512", videoCount: "3" } }] }]]);
    expect(must(await channelStats({ token, fetch: f }))).toEqual({ channelId: "UCtest", title: "Gravitone test", publishedOn: "2026-11-01", subscribers: null, views: 512, videos: 3 });
    expect(calls[0]?.auth).toBe("Bearer access-1");
    const shown = google([["/channels", { items: [{ id: "UC2", snippet: {}, statistics: { hiddenSubscriberCount: false, subscriberCount: "41", viewCount: "0", videoCount: "0" } }] }]]);
    expect(must(await channelStats({ token, fetch: shown.f }))).toMatchObject({ subscribers: 41, views: 0, videos: 0, publishedOn: null });
  });

  it("a withheld like count is null, a video the API did not return is all null", async () => {
    const { f } = google([["/videos?part=statistics", { items: [{ id: "v1", statistics: { viewCount: "9", commentCount: "1" } }] }]]);
    const m = must(await videoStats({ token, fetch: f }, ["v1", "gone"]));
    expect(m.get("v1")).toEqual({ views: 9, likes: null, comments: 1 });
    expect(m.get("gone")).toEqual({ views: null, likes: null, comments: null });
  });

  it("Analytics: a row is read by its column names; a range with no rows is all null; the ranges end today", async () => {
    const headers = [{ name: "views" }, { name: "estimatedMinutesWatched" }, { name: "averageViewDuration" }, { name: "subscribersGained" }];
    const { f, calls } = google([["youtubeanalytics", { columnHeaders: headers, rows: [[12, 7, 35, 0]] }]]);
    expect(must(await analytics({ token, fetch: f }, { startDate: "2026-11-01", endDate: "2026-11-22" }))).toEqual({ views: 12, estimatedMinutesWatched: 7, averageViewDuration: 35, subscribersGained: 0 });
    expect(calls[0]?.url).toBe("https://youtubeanalytics.googleapis.com/v2/reports?ids=channel==MINE&startDate=2026-11-01&endDate=2026-11-22&metrics=views,estimatedMinutesWatched,averageViewDuration,subscribersGained");
    const empty = google([["youtubeanalytics", { columnHeaders: headers }]]);
    expect(must(await analytics({ token, fetch: empty.f }, { startDate: "2026-11-01", endDate: "2026-11-22" }))).toEqual({ views: null, estimatedMinutesWatched: null, averageViewDuration: null, subscribersGained: null });
    expect(statsRanges("2026-11-01", new Date("2026-11-22T10:00:00Z"))).toEqual({ lifetime: { startDate: "2026-11-01", endDate: "2026-11-22" }, last28: { startDate: "2026-10-26", endDate: "2026-11-22" } });
    expect(statsRanges(null, new Date("2026-11-22T10:00:00Z")).lifetime).toBeNull();
  });

  it("Google's refusal comes back as its own sentence", async () => {
    const { f } = google([["youtubeanalytics", { error: { message: "Request had insufficient authentication scopes." } }, 403]]);
    const r = await analytics({ token, fetch: f }, { startDate: "2026-11-01", endDate: "2026-11-22" });
    expect(r.ok ? "" : r.error.message).toBe("reports.query refused: Request had insufficient authentication scopes.");
  });

  it("the snapshot keeps one reading per account, nulls as nulls; an account never read has no key", async () => {
    const env = { YOUTUBE_ACCOUNTS_DIR: path.join(dir, "snap") };
    expect(await readStatsSnapshot(env)).toEqual({});
    await saveStatsSnapshot("yt:a", { subscribers: null, views: 5, videos: 1, at: "2026-11-22T10:00:00.000Z" }, env);
    await saveStatsSnapshot("yt:b", { subscribers: 3, views: 0, videos: 0, at: "2026-11-22T10:01:00.000Z" }, env);
    await saveStatsSnapshot("yt:a", { subscribers: null, views: 6, videos: 1, at: "2026-11-22T11:00:00.000Z" }, env);
    expect(await readStatsSnapshot(env)).toEqual({ "yt:a": { subscribers: null, views: 6, videos: 1, at: "2026-11-22T11:00:00.000Z" }, "yt:b": { subscribers: 3, views: 0, videos: 0, at: "2026-11-22T10:01:00.000Z" } });
    expect(JSON.parse(readFileSync(path.join(dir, "snap", "stats.json"), "utf8"))["yt:a"].subscribers).toBeNull();
  });
});

describe("channel-set: read, merge, write the whole part", () => {
  const current = { channel: { title: "Gravitone test", description: "old", keywords: "data \"stat reels\"", country: "CZ", unsubscribedTrailer: "tr1" }, image: { bannerExternalUrl: "https://yt3/old" } };

  it("live: the PUT carries every field it read, with only the named one replaced", async () => {
    const { f, calls } = google([
      ["part=brandingSettings&mine=true", { items: [{ id: "UCtest", brandingSettings: current }] }],
      ["part=brandingSettings", { id: "UCtest" }],
    ]);
    must(await setChannel({ description: "Numbers that move." }, { dry: false, wire: { token, fetch: f } }));
    expect(calls.map((c) => c.method)).toEqual(["GET", "PUT"]);
    expect(calls[1]?.body).toEqual({ id: "UCtest", brandingSettings: { channel: { ...current.channel, description: "Numbers that move." }, image: current.image } });
  });

  it("dry: no request, the plan names both calls and no Authorization", async () => {
    const o = must(await setChannel({ keywords: "stats history", country: "US" }, { dry: true }));
    expect(o.calls.map((c) => `${c.method} ${c.url}`)).toEqual(["GET https://www.googleapis.com/youtube/v3/channels?part=brandingSettings&mine=true", "PUT https://www.googleapis.com/youtube/v3/channels?part=brandingSettings"]);
    expect(JSON.stringify(o)).not.toMatch(/authorization|Bearer/i);
    expect(mergeBranding(null, { country: "US" })).toEqual({ channel: { country: "US" } });
  });
});

/** The first bytes of a PNG: the signature and an IHDR naming `w` x `h` (all imageDims reads). */
const png = (w: number, h: number, size = 64): Uint8Array => {
  const b = new Uint8Array(size);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};

describe("banner", () => {
  it("refuses a small image, an oversized file and a non-image before any request", async () => {
    expect(bannerProblem(png(1920, 1080))).toBe("the banner is 1920x1080; YouTube takes 2048x1152 at least");
    expect(bannerProblem(png(2560, 1440, 6 * 1024 * 1024 + 1))).toBe("the banner is 6.0 MB; YouTube takes 6 MB at most");
    expect(bannerProblem(new Uint8Array([1, 2, 3, 4]))).toBe("a banner is a PNG or a JPEG");
    expect(bannerProblem(png(2560, 1440))).toBeNull();
    const { f, calls } = google([]);
    const r = await setBanner(png(1024, 576), { dry: false, wire: { token, fetch: f } });
    expect(r.ok ? "" : r.error.code).toBe("invalid");
    expect(calls).toEqual([]);
  });

  it("live: inserts the bytes, then sets the returned url over the whole part it read", async () => {
    const { f, calls } = google([
      ["channelBanners/insert", { url: "https://yt3.googleusercontent.com/new" }],
      ["part=brandingSettings&mine=true", { items: [{ id: "UCtest", brandingSettings: { channel: { description: "keep me" } } }] }],
      ["part=brandingSettings", { id: "UCtest" }],
    ]);
    must(await setBanner(png(2560, 1440), { dry: false, wire: { token, fetch: f } }));
    expect(calls.map((c) => c.method)).toEqual(["POST", "GET", "PUT"]);
    expect(calls[0]?.url).toBe("https://www.googleapis.com/upload/youtube/v3/channelBanners/insert?uploadType=media");
    expect(calls[2]?.body).toEqual({ id: "UCtest", brandingSettings: { channel: { description: "keep me" }, image: { bannerExternalUrl: "https://yt3.googleusercontent.com/new" } } });
  });
});
