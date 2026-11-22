import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { addAccount, getAccount, listAccounts, saveConnection, setCard, type AccountRow } from "../../lib/publish/accounts.ts";
import { applyCard, cardDoor, keywordsLine, parseKeywords } from "../../lib/publish/card.ts";
import type { TokenProvider } from "../../lib/publish/oauth.ts";

// THE CHANNEL CARD (spark youtube-channel-fleet WP3), on a temp YOUTUBE_ACCOUNTS_DIR and a fake fetch. What is
// pinned: a card's fields survive the file and an absent one is an absent key; the card closes at connect; the
// door refuses what YouTube would refuse (a description past 1000 characters) before anything is written; and
// apply-card plans exactly the steps the card has things for, naming the avatar as the one it cannot send.

const dir = mkdtempSync(path.join(tmpdir(), "gt-yt-cards-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;
let env: Record<string, string>;
beforeEach(() => {
  n += 1;
  env = { YOUTUBE_ACCOUNTS_DIR: path.join(dir, `fleet-${n}`) };
});
const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const token: TokenProvider = { getAccessToken: () => Promise.resolve("access-1") };

/** The first bytes of a PNG: the signature and an IHDR naming `w` x `h` (all imageDims reads). */
const png = (w: number, h: number): Uint8Array => {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};
const banner = path.join(dir, "banner.png");
const avatar = path.join(dir, "avatar.jpg");
writeFileSync(banner, png(2560, 1440));
writeFileSync(avatar, "jpeg");

const connect = (id: string) => must(saveConnection(id, { channelId: "UCcard", title: "Data Reels", refreshToken: "rt", scopes: ["s"] }, env));

describe("the card on the row", () => {
  it("every field round-trips through accounts.json; an account with no card has none of the keys", () => {
    const fields = must(cardDoor({ title: " Data Reels ", niche: "stat reels", description: "Numbers that move.", keywords: 'data "stat reels" history', banner, avatar }));
    expect(fields).toEqual({ title: "Data Reels", niche: "stat reels", description: "Numbers that move.", keywords: ["data", "stat reels", "history"], bannerFile: banner, avatarFile: avatar });
    must(addAccount({ handle: "DataReels", ...fields }, env));
    must(addAccount({ handle: "bare", ...must(cardDoor({})) }, env));
    const [full, bare] = must(listAccounts(env));
    expect(full).toEqual({ id: "yt:datareels", handle: "DataReels", status: "card", ...fields });
    for (const k of ["title", "niche", "description", "keywords", "bannerFile", "avatarFile"]) expect(bare).not.toHaveProperty(k);
    expect(keywordsLine(parseKeywords('data "stat reels" history'))).toBe('data "stat reels" history');
  });

  it("card-set replaces the named fields and keeps the rest; once connected the card is closed", () => {
    must(addAccount({ handle: "DataReels", ...must(cardDoor({ description: "first", keywords: "a b" })) }, env));
    const next = must(setCard("yt:datareels", must(cardDoor({ description: "second" })), env));
    expect(next).toMatchObject({ description: "second", keywords: ["a", "b"], status: "card" });
    expect(setCard("yt:datareels", {}, env).ok).toBe(false);
    const row = connect("yt:datareels");
    // the card's fields ride through connect untouched
    expect(row).toMatchObject({ status: "connected", description: "second", keywords: ["a", "b"] });
    const r = setCard("yt:datareels", { description: "third" }, env);
    expect(r.ok ? "" : `${r.error.code}: ${r.error.message}`).toBe("refused: yt:datareels is connected; its card is closed (npx tsx pipeline/publish.mts channel-set DataReels / banner DataReels)");
    expect(must(getAccount("yt:datareels", env)).description).toBe("second");
  });

  it("the door refuses a description past 1000 characters, an image that is not png/jpg, a file that is not there", () => {
    expect(cardDoor({ description: "x".repeat(1000) }).ok).toBe(true);
    const long = cardDoor({ description: "x".repeat(1001) });
    expect(long.ok ? "" : long.error.message).toBe("card: description: the description is 1001 characters; YouTube takes 1000 at most");
    const gif = cardDoor({ banner: path.join(dir, "banner.gif") });
    expect(gif.ok ? "" : gif.error.message).toBe("card: bannerFile: the banner is a .png or .jpg file");
    const gone = cardDoor({ avatar: path.join(dir, "missing.png") });
    expect(gone.ok ? "" : gone.error.message).toBe(`card: the avatar file ${path.join(dir, "missing.png")} does not exist`);
    // a direct add past the door still meets the row schema's cap
    expect(addAccount({ handle: "longer", description: "x".repeat(1001) }, env).ok).toBe(false);
    expect(listAccounts(env).ok && must(listAccounts(env)).length).toBe(0);
  });
});

describe("apply-card", () => {
  const read = (f: string) => (f === banner ? Promise.resolve(png(2560, 1440)) : Promise.reject(new Error("ENOENT")));
  const row = (over: Partial<AccountRow>): AccountRow => ({ id: "yt:datareels", handle: "DataReels", status: "connected", channelId: "UCcard", ...over });

  it("dry: plans description and keywords, then the banner, and names the avatar as a manual step with its file", async () => {
    const r = must(await applyCard(row({ description: "Numbers that move.", keywords: ["data", "stat reels"], bannerFile: banner, avatarFile: avatar }), { dry: true }, read));
    expect(r.steps.map((s) => s.what)).toEqual(["channel", "banner"]);
    const put = r.steps[0]?.calls.find((c) => c.method === "PUT")?.body as { brandingSettings: { channel: unknown } };
    expect(put.brandingSettings.channel).toEqual({ description: "Numbers that move.", keywords: 'data "stat reels"' });
    expect(r.steps[1]?.calls.map((c) => c.method)).toEqual(["POST", "GET", "PUT"]);
    expect(r.manual).toEqual([`avatar: no API sets a profile picture; upload ${avatar} at https://studio.youtube.com/channel/UCcard/editing/profile`]);
  });

  it("a card with no banner makes no banner call; one with no description or keywords makes no channel call", async () => {
    const noBanner = must(await applyCard(row({ description: "d" }), { dry: true }, read));
    expect(noBanner.steps.map((s) => s.what)).toEqual(["channel"]);
    expect(noBanner.steps.flatMap((s) => s.calls).some((c) => c.url.includes("channelBanners"))).toBe(false);
    expect(noBanner.manual).toEqual([]);
    const bannerOnly = must(await applyCard(row({ bannerFile: banner }), { dry: true }, read));
    expect(bannerOnly.steps.map((s) => s.what)).toEqual(["banner"]);
  });

  it("refuses a card that is not connected, an empty card, and a banner under the floor before any request", async () => {
    const card = await applyCard(row({ status: "card", description: "d" }), { dry: true }, read);
    expect(card.ok ? "" : card.error.code).toBe("refused");
    expect((await applyCard(row({}), { dry: true }, read)).ok).toBe(false);
    const calls: string[] = [];
    const f = (async (u: RequestInfo | URL) => {
      calls.push(String(u));
      return new Response("{}");
    }) as typeof fetch;
    const small = await applyCard(row({ description: "d", bannerFile: banner }), { dry: false, wire: { token, fetch: f } }, () => Promise.resolve(png(1920, 1080)));
    expect(small.ok ? "" : small.error.message).toBe(`${banner}: the banner is 1920x1080; YouTube takes 2048x1152 at least`);
    expect(calls).toEqual([]);
  });

  it("live: the channel write sends the keyword line over what it read, then the banner goes up", async () => {
    const sent: { method: string; url: string; body: unknown }[] = [];
    const f = (async (u: RequestInfo | URL, init?: RequestInit) => {
      const url = String(u);
      sent.push({ method: init?.method ?? "GET", url, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
      if (url.includes("channelBanners")) return new Response(JSON.stringify({ url: "https://yt3/new" }));
      if (url.includes("mine=true")) return new Response(JSON.stringify({ items: [{ id: "UCcard", brandingSettings: { channel: { country: "CZ" } } }] }));
      return new Response(JSON.stringify({ id: "UCcard" }));
    }) as typeof fetch;
    must(await applyCard(row({ keywords: ["data", "stat reels"], bannerFile: banner }), { dry: false, wire: { token, fetch: f } }, read));
    expect(sent.map((c) => c.method)).toEqual(["GET", "PUT", "POST", "GET", "PUT"]);
    expect(sent[1]?.body).toEqual({ id: "UCcard", brandingSettings: { channel: { country: "CZ", keywords: 'data "stat reels"' } } });
  });
});
