import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseJsonAt } from "@gt/domain/door";
import type { Actor } from "@gt/domain/event";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { getSlot } from "@gt/kernel/slots/read";
import { createSlot } from "@gt/kernel/slots/write";
import { publishTick } from "@gt/producers/publish/tick";
import { z } from "zod";

import { blobRootOf } from "../../lib/kernelProcess.ts";
import { publishDeps } from "../../lib/producers/publish.ts";
import { addAccount, connectedCount, getAccount, listAccounts, revoke, saveConnection, tokenProviderFor, type AccountRow } from "../../lib/publish/accounts.ts";
import { channelReadiness } from "../../lib/publish/channels.ts";
import { connectAccount, verifyChannel } from "../../lib/publish/connect.ts";
import { consentLoopback, YOUTUBE_SCOPES, type TokenProvider } from "../../lib/publish/oauth.ts";

// THE CHANNEL FLEET'S SERVER HALF (spark youtube-channel-fleet WP1), with NO network: the account
// registry on a temp dir, the connect probe against a fake `channels.list`, the loopback consent
// against a fake token endpoint (its redirect is this test's own request to 127.0.0.1), and the
// YouTube binding choosing a slot's token by its account. The property pinned throughout is the
// one a fleet cannot afford to lose: a token never leaves secrets.json except into a provider,
// and a slot that names a channel never goes out on another.

const dir = mkdtempSync(path.join(tmpdir(), "gt-yt-accounts-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const OP: Actor = { kind: "operator", id: "op" };
const EXPORT = "0b1c2d3e-4f50-4617-8a9b-cafe0000aaaa";
const TOKEN = "1//refresh-token-that-must-never-print";
const CLIENT = { YOUTUBE_CLIENT_ID: "cid", YOUTUBE_CLIENT_SECRET: "csecret" };
let n = 0;
let env: Record<string, string>;
let root: string;

beforeEach(() => {
  root = path.join(dir, `w-${++n}`);
  env = { YOUTUBE_ACCOUNTS_DIR: path.join(root, "youtube"), ...CLIENT };
});

const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const connection = (over: Partial<{ channelId: string; title: string }> = {}) => ({ channelId: "UCaaa", title: "Side Quest", refreshToken: TOKEN, scopes: [...YOUTUBE_SCOPES], ...over });

describe("the account registry", () => {
  it("adds a card with an id minted once from the handle, finds it by id or @handle, and refuses a taken or malformed handle", () => {
    const a = must(addAccount({ handle: "@SideQuest", title: "Side Quest", niche: "stat reels" }, env));
    expect(a).toEqual({ id: "yt:sidequest", handle: "SideQuest", title: "Side Quest", niche: "stat reels", status: "card" });
    expect(must(getAccount("yt:sidequest", env))).toEqual(a);
    expect(must(getAccount("@sidequest", env))).toEqual(a);
    expect(must(addAccount({ handle: "night.ledger" }, env))).not.toHaveProperty("title");
    const again = addAccount({ handle: "sideQUEST" }, env);
    expect(again.ok ? "" : again.error.code).toBe("conflict");
    expect(addAccount({ handle: "has space" }, env).ok).toBe(false);
    expect(must(listAccounts(env)).map((r) => r.id)).toEqual(["yt:sidequest", "yt:night.ledger"]);
    expect(getAccount("nobody", env).ok).toBe(false);
  });

  it("a connection writes the token to secrets.json only; the rows, the list and its JSON never carry it", () => {
    must(addAccount({ handle: "sidequest" }, env));
    const row = must(saveConnection("yt:sidequest", connection(), env, () => new Date("2026-11-21T10:00:00.000Z")));
    expect(row).toEqual({ id: "yt:sidequest", handle: "sidequest", title: "Side Quest", channelId: "UCaaa", status: "connected", connectedAt: "2026-11-21T10:00:00.000Z", scopes: [...YOUTUBE_SCOPES] });
    expect(JSON.stringify(must(listAccounts(env)))).not.toContain(TOKEN);
    expect(readFileSync(path.join(env["YOUTUBE_ACCOUNTS_DIR"] ?? "", "accounts.json"), "utf8")).not.toContain(TOKEN);
    expect(readFileSync(path.join(env["YOUTUBE_ACCOUNTS_DIR"] ?? "", "secrets.json"), "utf8")).toContain(TOKEN);
    if (process.platform !== "win32") expect(statSync(path.join(env["YOUTUBE_ACCOUNTS_DIR"] ?? "", "secrets.json")).mode & 0o777).toBe(0o600);
    expect(connectedCount(env)).toBe(1);
    expect(tokenProviderFor("yt:sidequest", env)).not.toBeNull();
  });

  it("refuses a token for another channel than the row's, and one channel on two accounts", () => {
    must(addAccount({ handle: "sidequest" }, env));
    must(addAccount({ handle: "other" }, env));
    must(saveConnection("yt:sidequest", connection(), env));
    const drift = saveConnection("yt:sidequest", connection({ channelId: "UCbbb" }), env);
    expect(drift.ok ? "" : drift.error.message).toBe("yt:sidequest is channel UCaaa; this token controls UCbbb");
    const twice = saveConnection("yt:other", connection(), env);
    expect(twice.ok ? "" : twice.error.message).toBe("channel UCaaa is already account yt:sidequest");
    expect(must(getAccount("yt:other", env)).status).toBe("card");
  });

  it("no provider for a card, a revoked account, an unknown one, or a box without the OAuth client; revoke keeps the channel id", () => {
    must(addAccount({ handle: "sidequest" }, env));
    expect(tokenProviderFor("yt:sidequest", env)).toBeNull();
    must(saveConnection("yt:sidequest", connection(), env));
    expect(tokenProviderFor("yt:sidequest", { YOUTUBE_ACCOUNTS_DIR: env["YOUTUBE_ACCOUNTS_DIR"] ?? "" })).toBeNull();
    expect(tokenProviderFor("yt:nobody", env)).toBeNull();
    const r = must(revoke("yt:sidequest", env));
    expect(r).toMatchObject({ status: "revoked", channelId: "UCaaa" });
    expect(tokenProviderFor("yt:sidequest", env)).toBeNull();
    expect(readFileSync(path.join(env["YOUTUBE_ACCOUNTS_DIR"] ?? "", "secrets.json"), "utf8")).not.toContain(TOKEN);
    expect(connectedCount(env)).toBe(0);
  });

  it("a corrupt accounts.json is an error, never an empty fleet an add would overwrite", () => {
    mkdirSync(env["YOUTUBE_ACCOUNTS_DIR"] ?? "", { recursive: true });
    writeFileSync(path.join(env["YOUTUBE_ACCOUNTS_DIR"] ?? "", "accounts.json"), "{ not json");
    expect(listAccounts(env).ok).toBe(false);
    expect(addAccount({ handle: "sidequest" }, env).ok).toBe(false);
    expect(readFileSync(path.join(env["YOUTUBE_ACCOUNTS_DIR"] ?? "", "accounts.json"), "utf8")).toBe("{ not json");
  });
});

// ── the connect probe ────────────────────────────────────────────────────────

const token: TokenProvider = { getAccessToken: () => Promise.resolve("access-1") };
const row: AccountRow = { id: "yt:sidequest", handle: "SideQuest", status: "card" };
const channels = (items: unknown[], status = 200) => {
  const calls: { url: string; auth: string | null }[] = [];
  const f = ((u: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(u), auth: new Headers(init?.headers).get("authorization") });
    return Promise.resolve(new Response(JSON.stringify(status === 200 ? { items } : { error: { message: "Request had insufficient authentication scopes." } }), { status }));
  }) as typeof fetch;
  return { f, calls };
};
const item = (id: string, customUrl: string) => ({ id, snippet: { title: "Side Quest", customUrl } });

describe("verifyChannel - which channel the token controls", () => {
  it("accepts exactly one channel whose handle is the row's, case-insensitively, asking mine=true with the token", async () => {
    const { f, calls } = channels([item("UCaaa", "@sidequest")]);
    expect(must(await verifyChannel(row, token, f))).toEqual({ channelId: "UCaaa", title: "Side Quest", handle: "sidequest" });
    expect(calls).toEqual([{ url: "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", auth: "Bearer access-1" }]);
  });

  it("refuses the wrong brand channel with both handles in the sentence", async () => {
    const r = await verifyChannel(row, token, channels([item("UCzzz", "@nightledger")]).f);
    expect(r.ok ? "" : r.error.message).toBe("the consent picked @nightledger (UCzzz), not @SideQuest; pick @SideQuest on the consent screen, nothing saved");
  });

  it("refuses a channel id that drifted from the row's", async () => {
    const r = await verifyChannel({ ...row, channelId: "UCaaa", status: "revoked" }, token, channels([item("UCbbb", "@sidequest")]).f);
    expect(r.ok ? "" : r.error.message).toBe("yt:sidequest is channel UCaaa, but the consent picked channel UCbbb; nothing saved");
  });

  it("refuses zero channels and two, and carries Google's own sentence on a refusal", async () => {
    const zero = await verifyChannel(row, token, channels([]).f);
    expect(zero.ok ? "" : zero.error.message).toBe("the consented Google account has no YouTube channel; yt:sidequest saved nothing");
    const two = await verifyChannel(row, token, channels([item("UCaaa", "@sidequest"), item("UCbbb", "@b")]).f);
    expect(two.ok ? "" : two.error.message).toContain("2 channels");
    const denied = await verifyChannel(row, token, channels([], 403).f);
    expect(denied.ok ? "" : denied.error.message).toBe("channels.list refused: Request had insufficient authentication scopes.");
  });
});

describe("connectAccount - consent, probe, save", () => {
  const tokenEndpoint = (items: unknown[]) =>
    ((u: RequestInfo | URL) =>
      String(u).startsWith("https://oauth2.googleapis.com/token")
        ? Promise.resolve(new Response(JSON.stringify({ access_token: "access-2", expires_in: 3600 }), { status: 200 }))
        : Promise.resolve(new Response(JSON.stringify({ items }), { status: 200 }))) as typeof fetch;

  it("saves a proven channel; the answer is the row, the token only on disk", async () => {
    must(addAccount({ handle: "sidequest" }, env));
    const consent = () => Promise.resolve({ refreshToken: TOKEN, scopes: [...YOUTUBE_SCOPES] });
    const r = must(await connectAccount("@sidequest", env, { consent, fetch: tokenEndpoint([item("UCaaa", "@SideQuest")]) }));
    expect(r).toMatchObject({ id: "yt:sidequest", status: "connected", channelId: "UCaaa", title: "Side Quest" });
    expect(JSON.stringify(r)).not.toContain(TOKEN);
  });

  it("saves nothing when a scope was unticked or the probe picks another channel", async () => {
    must(addAccount({ handle: "sidequest" }, env));
    const partial = () => Promise.resolve({ refreshToken: TOKEN, scopes: [YOUTUBE_SCOPES[0]] });
    const r1 = await connectAccount("sidequest", env, { consent: partial, fetch: tokenEndpoint([item("UCaaa", "@sidequest")]) });
    expect(r1.ok ? "" : r1.error.message).toContain("did not grant https://www.googleapis.com/auth/youtube.force-ssl");
    const full = () => Promise.resolve({ refreshToken: TOKEN, scopes: [...YOUTUBE_SCOPES] });
    const r2 = await connectAccount("sidequest", env, { consent: full, fetch: tokenEndpoint([item("UCzzz", "@other")]) });
    expect(r2.ok).toBe(false);
    expect(must(getAccount("sidequest", env)).status).toBe("card");
    expect(connectedCount(env)).toBe(0);
  });
});

describe("consentLoopback - the installed-app flow, against a local redirect", () => {
  it("sends PKCE S256 with offline access and a consent prompt, refuses a foreign state, and exchanges the code with its verifier", async () => {
    let body = "";
    const fake = ((_u: RequestInfo | URL, init?: RequestInit) => {
      body = String(init?.body);
      return Promise.resolve(new Response(JSON.stringify({ refresh_token: TOKEN, scope: YOUTUBE_SCOPES.join(" ") }), { status: 200 }));
    }) as typeof fetch;
    let sent: URL | undefined;
    const done = consentLoopback({
      ...{ clientId: "cid", clientSecret: "csecret" },
      scopes: YOUTUBE_SCOPES,
      fetch: fake,
      openUrl: (url) => {
        sent = new URL(url);
        const redirect = sent.searchParams.get("redirect_uri") ?? "";
        void (async () => {
          expect((await fetch(`${redirect}/?code=c1&state=forged`)).status).toBe(400);
        })();
      },
    });
    await expect(done).rejects.toThrow("state this run did not issue");
    expect(sent?.origin).toBe("https://accounts.google.com");
    expect(Object.fromEntries(sent?.searchParams ?? [])).toMatchObject({ access_type: "offline", prompt: "select_account consent", code_challenge_method: "S256", response_type: "code", scope: YOUTUBE_SCOPES.join(" ") });
    expect(sent?.searchParams.get("redirect_uri")).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

    const ok = await consentLoopback({
      clientId: "cid",
      clientSecret: "csecret",
      scopes: YOUTUBE_SCOPES,
      fetch: fake,
      openUrl: (url) => {
        const u = new URL(url);
        void fetch(`${u.searchParams.get("redirect_uri") ?? ""}/?code=c2&state=${u.searchParams.get("state") ?? ""}`);
      },
    });
    expect(ok).toEqual({ refreshToken: TOKEN, scopes: [...YOUTUBE_SCOPES] });
    const form = new URLSearchParams(body);
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(form.get("code")).toBe("c2");
    expect(form.get("code_verifier")?.length).toBeGreaterThanOrEqual(43);
  });
});

// ── the binding: whose token a slot spends ───────────────────────────────────

describe("the YouTube binding picks a slot's token by its account", () => {
  const ENV = ["PUBLISH_EXPORTS_DIR", "AD_EXPORT_DIR", "PUBLISH_STORE_DIR"] as const;
  let saved: Record<string, string | undefined> = {};
  let fetches: string[] = [];
  const realFetch = globalThis.fetch;
  let k: Kernel;

  beforeEach(() => {
    saved = Object.fromEntries(ENV.map((e) => [e, process.env[e]]));
    mkdirSync(path.join(root, "exports"), { recursive: true });
    process.env["PUBLISH_EXPORTS_DIR"] = path.join(root, "exports");
    process.env["PUBLISH_STORE_DIR"] = path.join(root, "publish");
    delete process.env["AD_EXPORT_DIR"];
    writeFileSync(path.join(root, "exports", `${EXPORT}.mp4`), Buffer.alloc(300_000, 7));
    fetches = [];
    globalThis.fetch = ((u: RequestInfo | URL) => {
      fetches.push(String(u));
      return Promise.reject(new Error("network refused by publish-accounts.test"));
    }) as typeof fetch;
    k = must(openKernel(path.join(root, "store.sqlite")));
  });
  afterEach(() => {
    k.close();
    globalThis.fetch = realFetch;
    for (const e of ENV) {
      if (saved[e] === undefined) delete process.env[e];
      else process.env[e] = saved[e];
    }
  });

  const due = (account?: string): string =>
    must(createSlot(k.store, { libraryItemId: `video:export:${EXPORT}`, channel: "youtube", at: new Date(Date.now() - 60_000).toISOString(), title: "A cut", description: "probe", tags: ["a"], ...(account === undefined ? {} : { account }) }, OP)).slot.id;

  it("a dry plan names the account by id, and nothing in it is a token", async () => {
    must(addAccount({ handle: "sidequest" }, env));
    must(saveConnection("yt:sidequest", connection(), env));
    const deps = must(publishDeps({ store: k.store, env: { GRAVITONE_DRY_ONLY: "1", ...env } }));
    due("yt:sidequest");
    const r = must(await publishTick(deps, new Date()));
    const o = r.outcomes[0];
    if (o?.kind !== "published" || o.plan === undefined) throw new Error(JSON.stringify(r));
    const text = new TextDecoder().decode(must(await blobStore(blobRootOf(k.store)).read(o.plan.ref)));
    expect(must(parseJsonAt("plan", z.object({ account: z.string(), slot: z.object({ account: z.string() }) }), text))).toMatchObject({ account: "yt:sidequest", slot: { account: "yt:sidequest" } });
    expect(text).not.toContain(TOKEN);
    expect(fetches).toEqual([]);
  });

  it("live, a slot on an account that is not connected fails naming it and the connect command; it never falls back to the legacy token", async () => {
    must(addAccount({ handle: "sidequest" }, env));
    const deps = must(publishDeps({ store: k.store, env: { PUBLISH_MODE: "live", YOUTUBE_REFRESH_TOKEN: "legacy", ...env } }));
    expect(deps.mode.kind).toBe("live");
    const id = due("yt:sidequest");
    const r = must(await publishTick(deps, new Date()));
    expect(r.outcomes.map((o) => o.kind)).toEqual(["failed"]);
    expect(must(getSlot(k.store, id)).slot.error).toBe("yt:sidequest is not connected (npx tsx pipeline/publish.mts connect sidequest)");
    expect(fetches).toEqual([]);
  });

  it("readiness reads live on a connected account alone, with no legacy refresh token", () => {
    expect(channelReadiness({ NODE_ENV: "test", PUBLISH_MODE: "live", ...env }).channels[0]?.status).toBe("dry");
    must(addAccount({ handle: "sidequest" }, env));
    must(saveConnection("yt:sidequest", connection(), env));
    const yt = channelReadiness({ NODE_ENV: "test", PUBLISH_MODE: "live", ...env }).channels[0];
    expect(yt?.status).toBe("live");
    expect(yt?.note).toContain("1 connected account(s)");
  });
});
