import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Nothing here may open the operator's store or read the operator's channel accounts: the kernel,
// the v1 publish root, the accounts dir and every channel variable point at this file's own world.
const W = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "floor-accounts-"));
  process.env["GRAVITONE_STORE_PATH"] = join(dir, "store.sqlite");
  process.env["PUBLISH_STORE_DIR"] = join(dir, "publish");
  process.env["YOUTUBE_ACCOUNTS_DIR"] = join(dir, "youtube");
  for (const v of ["PUBLISH_MODE", "PUBLISH_MISSED_MIN", "YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN", "TIKTOK_ACCESS_TOKEN", "INSTAGRAM_ACCESS_TOKEN", "INSTAGRAM_USER_ID", "GRAVITONE_DRY_ONLY", "GRAVITONE_PRODUCE_SIDE"]) delete process.env[v];
  process.env["LOCAL_BINARIES"] = "off";
  return { accounts: join(dir, "youtube") };
});

import { createSlot } from "@gt/kernel/slots/write";

import { handleOf, realDetail, realSlots } from "../../app/(studio)/floor/_calendar/real.ts";
import { ACCOUNTS_SOURCE, accountFactsOf, NO_STORE_FACTS, readinessOf } from "../../app/(studio)/floor/_calendar/readiness.ts";
import { closeKernel, kernel } from "../../lib/kernelStore.ts";
import { listAccounts } from "../../lib/publish/accounts.ts";

// THE MONTH'S YOUTUBE ROW CARRIES THE CHANNEL'S ACCOUNTS (spark youtube-channel-fleet WP2b): each
// account from the registry with its standing and its last stats reading (null where nobody read
// it - a dash, never 0), nothing at all while the registry holds none, and a registry or snapshot
// that cannot be read said in its own sentence rather than thrown or drawn as an empty fleet.

const ROWS = {
  accounts: [
    { id: "yt:camefromnowhere", handle: "CameFromNowhere", title: "Came From Nowhere", channelId: "UC123", status: "connected", connectedAt: "2026-11-20T10:00:00.000Z" },
    { id: "yt:smallnightstories", handle: "SmallNightStories", status: "card" },
  ],
};
const STATS = { "yt:camefromnowhere": { subscribers: 4210, views: 318904, videos: 0, at: "2026-11-21T06:00:00.000Z" } };

function must<T>(r: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: Error }): T {
  if (!r.ok) throw r.error;
  return r.value;
}
const put = (file: string, text: string): void => {
  mkdirSync(W.accounts, { recursive: true });
  writeFileSync(path.join(W.accounts, file), text);
};

beforeEach(() => rmSync(W.accounts, { recursive: true, force: true }));
afterAll(() => closeKernel());

describe("the youtube row's accounts", () => {
  it("no accounts dir: no key on any row, no problem - the row as it was", async () => {
    expect(await accountFactsOf()).toEqual({ accounts: [] });
    const r = must(readinessOf([], NO_STORE_FACTS, process.env, []));
    expect(r.channels.every((c) => !("accounts" in c))).toBe(true);
    const month = await realSlots();
    expect(month.problems).toEqual([]);
    expect(month.facts?.channels.find((c) => c.channel === "youtube")).not.toHaveProperty("accounts");
  });

  it("each account with its standing and its reading; one never read has nulls and no age; a measured 0 stays 0", async () => {
    put("accounts.json", JSON.stringify(ROWS));
    put("stats.json", JSON.stringify(STATS));
    const f = await accountFactsOf();
    expect(f.problem).toBeUndefined();
    expect(f.accounts).toEqual([
      { id: "yt:camefromnowhere", handle: "CameFromNowhere", title: "Came From Nowhere", standing: "connected", subscribers: 4210, views: 318904, videos: 0, statsAt: "2026-11-21T06:00:00.000Z" },
      { id: "yt:smallnightstories", handle: "SmallNightStories", standing: "card", subscribers: null, views: null, videos: null },
    ]);
    const yt = (await realSlots()).facts?.channels.find((c) => c.channel === "youtube");
    expect(yt?.accounts?.map((a) => a.handle)).toEqual(["CameFromNowhere", "SmallNightStories"]);
    // only youtube has accounts
    expect((await realSlots()).facts?.channels.filter((c) => c.accounts !== undefined).map((c) => c.channel)).toEqual(["youtube"]);
  });

  it("a registry that cannot be read is a problem in the registry's own sentence, never a throw", async () => {
    put("accounts.json", "{ not json");
    const said = listAccounts();
    expect(said.ok).toBe(false);
    const f = await accountFactsOf();
    expect(f).toEqual({ accounts: [], problem: { source: ACCOUNTS_SOURCE, error: said.ok ? "" : said.error.message } });
    const month = await realSlots();
    expect(month.problems).toContainEqual({ source: ACCOUNTS_SOURCE, error: said.ok ? "" : said.error.message });
    expect(month.facts?.channels.find((c) => c.channel === "youtube")).not.toHaveProperty("accounts");
  });

  it("a corrupt snapshot still lists the accounts, every count unknown, and says why", async () => {
    put("accounts.json", JSON.stringify(ROWS));
    put("stats.json", "[]");
    const f = await accountFactsOf();
    expect(f.accounts.map((a) => [a.handle, a.subscribers, a.statsAt])).toEqual([["CameFromNowhere", null, undefined], ["SmallNightStories", null, undefined]]);
    expect(f.problem?.source).toBe(ACCOUNTS_SOURCE);
    expect(f.problem?.error).toContain("stats.json");
  });
});

describe("a slot on an account", () => {
  it("carries its account and kind to the rail, and the registry's handle to its record; a legacy slot neither", async () => {
    put("accounts.json", JSON.stringify({ accounts: [{ ...ROWS.accounts[0], handle: "CameFromNowhereTV" }] }));
    const store = must(kernel()).store;
    const at = new Date(Date.now() + 86_400_000).toISOString();
    must(createSlot(store, { id: "sl-acct", libraryItemId: "video:export:acct1111", channel: "youtube", account: "yt:camefromnowhere", youtubeKind: "short", at, title: "Came from nowhere · 1", description: "", tags: [] }, { kind: "operator", id: "op" }));
    must(createSlot(store, { id: "sl-legacy", libraryItemId: "video:export:legacy11", channel: "youtube", at, title: "Legacy", description: "", tags: [] }, { kind: "operator", id: "op" }));
    const v = must(realDetail("sl-acct"));
    expect([v.slot.account, v.slot.youtubeKind, v.accountHandle]).toEqual(["yt:camefromnowhere", "short", "CameFromNowhereTV"]);
    const legacy = must(realDetail("sl-legacy"));
    expect(["account" in legacy.slot, "youtubeKind" in legacy.slot, "accountHandle" in legacy]).toEqual([false, false, false]);
    // the registry gone: the id's own handle, never a throw
    rmSync(W.accounts, { recursive: true, force: true });
    expect(handleOf("yt:camefromnowhere")).toBe("camefromnowhere");
  });
});
