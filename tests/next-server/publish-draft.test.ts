import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Actor } from "@gt/domain/event";
import type { Slot } from "@gt/domain/slot";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { getSlot } from "@gt/kernel/slots/read";
import { publishTick } from "@gt/producers/publish/tick";

import { blobRootOf } from "../../lib/kernelProcess.ts";
import { publishDeps, youtubeCategoryFor } from "../../lib/producers/publish.ts";
import { addAccount, saveConnection } from "../../lib/publish/accounts.ts";
import { defaultDraftAt, draftReel, kindProblem, wordsFromIdea, type Probed } from "../../lib/publish/draft.ts";
import { YOUTUBE_SCOPES } from "../../lib/publish/oauth.ts";
import { sha256File } from "../../lib/publish/youtube.ts";

// THE REEL DRAFT (spark youtube-channel-fleet WP2, operator direction 2026-11-22): `short` uploads the phone face,
// `video` the desktop face, each probed against what YouTube files as a Short. No ffprobe, no network: the reel
// root, the exports root, the accounts dir and the kernel store are temp; the probe is a table of the sizes this
// test says each file has.

const dir = mkdtempSync(path.join(tmpdir(), "gt-yt-draft-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const OP: Actor = { kind: "operator", id: "op" };
const ENV = ["PUBLISH_EXPORTS_DIR", "AD_EXPORT_DIR", "PUBLISH_STORE_DIR", "REELS_STORE_DIR"] as const;
const IDEA = { title: "Empires by land, 1500 to 1950", hook: "Which empire held the most land, and for how long?", path: "Spain under Philip II, then Britain after 1815, with the Mongol peak as the yardstick." };
const PHONE = { width: 1080, height: 1920, seconds: 60 };
const DESKTOP = { width: 1920, height: 1080, seconds: 120 };

let saved: Record<string, string | undefined> = {};
let n = 0;
let root: string;
let env: Record<string, string>;
let k: Kernel;
let sizes: Record<string, Probed>;
const realFetch = globalThis.fetch;
let fetches: string[] = [];

const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

/** A reel folder: reel.json naming the given copies and renders, each a real file whose sha it records. */
async function reel(slug: string, o: { copies?: ("phone" | "desktop")[]; renders?: ("phone" | "desktop")[]; publish?: unknown } = {}) {
  const film = path.join(root, "reels", slug, "film");
  mkdirSync(film, { recursive: true });
  const rec = async (file: string, fill: number) => {
    writeFileSync(path.join(film, file), Buffer.alloc(4096, fill));
    return { file, seconds: 1, bytes: 4096, sha: await sha256File(path.join(film, file)) };
  };
  const copies: Record<string, unknown> = {};
  const renders: Record<string, unknown> = {};
  for (const f of o.copies ?? []) copies[f] = { ...(await rec(`release-${f}.mp4`, f === "phone" ? 1 : 2)), encodedAt: "2026-11-21T10:00:00.000Z" };
  for (const f of o.renders ?? []) renders[f] = { ...(await rec(`film-${f}.mp4`, f === "phone" ? 3 : 4)), frames: 60, renderedAt: "2026-11-21T09:00:00.000Z" };
  const state = { v: 1, slug, stage: "planned", idea: IDEA, cuts: {}, film: { frames: 3600, renders, copies }, updatedAt: "2026-11-21T10:00:00.000Z" };
  writeFileSync(path.join(root, "reels", slug, "reel.json"), JSON.stringify(state));
  if (o.publish !== undefined) writeFileSync(path.join(film, "publish.json"), JSON.stringify(o.publish));
}

const probe = (file: string): Promise<Probed> => {
  const p = sizes[path.basename(file)];
  return p === undefined ? Promise.reject(new Error(`no size for ${file}`)) : Promise.resolve(p);
};

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((e) => [e, process.env[e]]));
  root = path.join(dir, `w-${++n}`);
  process.env["PUBLISH_EXPORTS_DIR"] = path.join(root, "exports");
  process.env["PUBLISH_STORE_DIR"] = path.join(root, "publish");
  process.env["REELS_STORE_DIR"] = path.join(root, "reels");
  delete process.env["AD_EXPORT_DIR"];
  env = { YOUTUBE_ACCOUNTS_DIR: path.join(root, "youtube"), YOUTUBE_CLIENT_ID: "cid", YOUTUBE_CLIENT_SECRET: "csecret" };
  must(addAccount({ handle: "Gravitonetest" }, env));
  must(saveConnection("yt:gravitonetest", { channelId: "UCtest", title: "Gravitone test", refreshToken: "1//never-printed", scopes: [...YOUTUBE_SCOPES] }, env));
  sizes = { "release-phone.mp4": PHONE, "release-desktop.mp4": DESKTOP, "film-phone.mp4": PHONE, "film-desktop.mp4": DESKTOP };
  fetches = [];
  globalThis.fetch = ((u: RequestInfo | URL) => {
    fetches.push(String(u));
    return Promise.reject(new Error("network refused by publish-draft.test"));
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

const draft = (input: { slug?: string; kind: "short" | "video"; account?: string; silent?: boolean; at?: string }) => {
  const deps = must(publishDeps({ store: k.store, env: { GRAVITONE_DRY_ONLY: "1", ...env } }));
  return draftReel({ slug: input.slug ?? "empires", kind: input.kind, account: input.account ?? "yt:gravitonetest", ...(input.silent === undefined ? {} : { silent: input.silent }), ...(input.at === undefined ? {} : { at: input.at }) }, { store: k.store, by: OP, env, probe, ready: () => deps.facts(Date.now()), now: () => Date.parse("2026-11-22T10:20:00.000Z") });
};
const message = (r: { ok: boolean; error?: Error }): string => (r.ok ? "" : (r.error?.message ?? ""));

describe("the kind picks the face", () => {
  it("short lands the phone release copy, video the desktop one: two exports, two slots on one account, each naming its kind", async () => {
    await reel("empires", { copies: ["phone", "desktop"], publish: { title: "Empires by land", description: "Sourced: Taagepera 1997.", tags: ["history"] } });
    const s = must(await draft({ kind: "short" }));
    const v = must(await draft({ kind: "video" }));
    expect([s.face, s.source, s.silent, s.derived]).toEqual(["phone", "film/release-phone.mp4", false, false]);
    expect([v.face, v.source]).toEqual(["desktop", "film/release-desktop.mp4"]);
    expect(s.exportId).toMatch(/^reel-empires-phone-[0-9a-f]{8}$/);
    expect(s.exportId).not.toBe(v.exportId);
    expect(readdirSync(path.join(root, "exports")).filter((f) => f.endsWith(".mp4")).sort()).toEqual([`${v.exportId}.mp4`, `${s.exportId}.mp4`].sort());
    expect(must(getSlot(k.store, s.slot.slot.id)).slot).toMatchObject({ account: "yt:gravitonetest", youtubeKind: "short", libraryItemId: `video:export:${s.exportId}`, title: "Empires by land", tags: ["history"], at: "2026-11-22T12:00:00.000Z" });
    expect(v.slot.slot.youtubeKind).toBe("video");
    expect(fetches).toEqual([]);
  });

  it("refuses a missing release copy without --silent, naming it, and never takes the other face; --silent takes the face's master", async () => {
    await reel("empires", { copies: ["desktop"], renders: ["phone", "desktop"] });
    const r = await draft({ kind: "short" });
    expect(message(r)).toBe("reel empires has no phone release copy (film/release-phone.mp4); encode it, or draft the silent master with --silent");
    expect(() => readdirSync(path.join(root, "exports"))).toThrow();
    const silent = must(await draft({ kind: "short", silent: true }));
    expect([silent.source, silent.silent]).toEqual(["film/film-phone.mp4", true]);
    // a face with a copy sends its copy even under --silent
    expect(must(await draft({ kind: "video", silent: true })).source).toBe("film/release-desktop.mp4");
  });

  it("refuses a landscape short and a short over 180 s with the measured numbers, and a video that is not landscape", async () => {
    await reel("empires", { copies: ["phone", "desktop"] });
    sizes["release-phone.mp4"] = { width: 1920, height: 1080, seconds: 60 };
    expect(message(await draft({ kind: "short" }))).toBe("reel empires: film/release-phone.mp4 is 1920x1080, landscape; a short is vertical or square");
    sizes["release-phone.mp4"] = { width: 1080, height: 1920, seconds: 181.4 };
    expect(message(await draft({ kind: "short" }))).toBe("reel empires: film/release-phone.mp4 runs 181.4 s; a short runs 180 s or less");
    sizes["release-desktop.mp4"] = { width: 1080, height: 1080, seconds: 120 };
    expect(message(await draft({ kind: "video" }))).toBe("reel empires: film/release-desktop.mp4 is 1080x1080; a video is landscape");
    expect(kindProblem("short", "f.mp4", { width: 1080, height: 1080, seconds: 180 })).toBeNull();
    expect(k.store.read((r) => r.get("SELECT count(*) AS n FROM slots"))).toMatchObject({ ok: true, value: { n: 0 } });
  });

  it("refuses an account that is not connected, before anything is copied", async () => {
    await reel("empires", { copies: ["phone"] });
    must(addAccount({ handle: "cardonly" }, env));
    expect(message(await draft({ kind: "short", account: "yt:cardonly" }))).toBe("yt:cardonly is card, not connected (npx tsx pipeline/publish.mts connect cardonly)");
    expect(() => readdirSync(path.join(root, "exports"))).toThrow();
  });
});

describe("the words", () => {
  it("derive from reel.json's idea when film/publish.json was never written, and say so", async () => {
    await reel("empires", { copies: ["phone"] });
    const d = must(await draft({ kind: "short" }));
    expect(d.derived).toBe(true);
    expect(d.slot.slot).toMatchObject({ title: IDEA.title, description: `${IDEA.hook}\n\n${IDEA.path}`, tags: [] });
    expect(wordsFromIdea({ ...IDEA, title: "x".repeat(130) }).title).toHaveLength(100);
  });

  it("--at defaults to an hour from now, up to the whole hour", () => {
    expect(defaultDraftAt(Date.parse("2026-11-22T10:20:00.000Z"))).toBe("2026-11-22T12:00:00.000Z");
    expect(defaultDraftAt(Date.parse("2026-11-22T10:00:00.000Z"))).toBe("2026-11-22T11:00:00.000Z");
  });
});

describe("the category", () => {
  const base = { title: "t" } as Pick<Slot, "youtubeKind">;
  it("is Education for a reel draft of either kind and Music for every other slot, as before", () => {
    expect(youtubeCategoryFor({ ...base, youtubeKind: "short" })).toBe("27");
    expect(youtubeCategoryFor({ ...base, youtubeKind: "video" })).toBe("27");
    expect(youtubeCategoryFor(base)).toBe("10");
  });

  it("rides into the dry upload plan of a drafted short", async () => {
    await reel("empires", { copies: ["phone"] });
    must(await draft({ kind: "short", at: new Date(Date.now() - 60_000).toISOString() }));
    const deps = must(publishDeps({ store: k.store, env: { GRAVITONE_DRY_ONLY: "1", ...env } }));
    const r = must(await publishTick(deps, new Date()));
    const o = r.outcomes[0];
    if (o?.kind !== "published" || o.plan === undefined) throw new Error(JSON.stringify(r));
    const text = new TextDecoder().decode(must(await blobStore(blobRootOf(k.store)).read(o.plan.ref)));
    expect(text).toContain('"categoryId":"27"');
    expect(text).toContain('"containsSyntheticMedia":true');
    expect(fetches).toEqual([]);
  });
});
