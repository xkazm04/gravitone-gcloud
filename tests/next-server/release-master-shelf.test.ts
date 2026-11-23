// THE RELEASE'S SHELF AND THE MASTER STAGE'S FOLLOW-UPS (spark audio-compose-unify S3, WP-F1) over a temp sound store
// and a temp kernel: a shelf take says whether it is a master version or has one (an archived version does not count),
// and the wizard's Tracks step offers Master only where mastering makes something new; a cover take added to a release
// through the wizard seeds CC BY-NC as one that starts a release does, so the review warns; an archived take is refused
// by both doors in the store's words; Package's URL leaves the master stage's `take=` behind; and an A/B whose sides
// carry the server's peaks decodes nothing before the first press. No vendor, no python.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-release-master-shelf-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { rmSync } from "node:fs";

import type { Actor } from "@gt/domain/event";
import type { Release, ShelfTake } from "@gt/domain/release";
import { releaseProblems } from "@gt/domain/release.problems";
import { decodeFirst, drawsItself } from "@gt/ui/components/ab/useAB.ts";

import { StepTracks } from "../../app/(studio)/audio/_release/wizard/StepTracks.tsx";
import type { StepProps } from "../../app/(studio)/audio/_release/wizard/steps.ts";
import { MASTER_FIXTURES } from "../../app/(studio)/audio/studio/_master/fixture.ts";
import { packageHref } from "../../app/(studio)/audio/studio/_package/ReleaseThis.tsx";
import { closeKernel } from "../../lib/kernelProcess.ts";
import { releaseOf } from "../../lib/release/draft.ts";
import { shelfOf, shelfTakeOf } from "../../lib/release/shelf.ts";
import { applyToRelease, createRelease, readRelease } from "../../lib/release/store.ts";
import { createTake } from "../../lib/sound/takes.ts";
import { archiveTrack } from "../../lib/sound/trackFacts.ts";
import type { SoundTake } from "../../lib/sound/types.ts";

const OP: Actor = { kind: "operator", id: "op-test" };
afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

const WAV = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0]);
async function seed(id: string, extra: Partial<SoundTake> = {}): Promise<SoundTake> {
  const meta: Partial<SoundTake> = { id, title: `Song ${id}`, kind: "music", provider: "suno", origin: "import", verdict: "kept", durationS: 180, ...extra };
  return (await createTake(meta, { bytes: WAV, mime: "audio/wav", name: `${id}.wav` })).take;
}

describe("a shelf take and its master", () => {
  const t = (id: string, o: Partial<SoundTake> = {}): SoundTake => ({ id, title: id, label: null, kind: "music", verdict: "kept", origin: "import", parentId: null, provider: "suno", stage: null, durationS: 100, measured: null, file: { path: `files/${id}.wav`, mime: "audio/wav", bytes: 4 }, ...o }) as SoundTake;
  const src = t("src");
  const mst = t("mst", { origin: "master", parentId: "src" });
  const gone = t("gone-mst", { origin: "master", parentId: "other", archivedAt: "2026-11-21T10:00:00.000Z" });
  const other = t("other");
  const child = t("child", { parentId: "plain", origin: "suno-return" });
  const plain = t("plain");

  it("is a master version, has one, or neither - an archived version does not count, nor a child that is not a master", () => {
    const all = [src, mst, gone, other, child, plain];
    expect(shelfTakeOf(mst, all).master).toBe("is");
    expect(shelfTakeOf(src, all).master).toBe("has");
    expect(shelfTakeOf(other, all).master).toBeUndefined();
    expect(shelfTakeOf(plain, all).master).toBeUndefined();
    expect("master" in shelfTakeOf(plain, all)).toBe(false);
    // Read alone, a take can only know that it is a master itself.
    expect(shelfTakeOf(src).master).toBeUndefined();
    expect(shelfTakeOf(mst).master).toBe("is");
  });

  it("the shelf is the kept music takes, finalized first, archived and unkept left out", () => {
    const fin = t("fin", { stage: "finalized" });
    const sfx = t("fx", { kind: "sfx" } as Partial<SoundTake>);
    const rejected = t("rej", { verdict: "rejected" });
    const ids = shelfOf([src, mst, gone, fin, sfx, rejected]).map((x) => x.takeId);
    expect(ids).toEqual(["fin", "src", "mst"]);
  });
});

describe("the wizard's Tracks step offers Master only where it makes something new", () => {
  const card = (id: string, master?: "is" | "has"): ShelfTake => ({ takeId: id, title: `T ${id}`, durationS: 200, audioHref: `/api/sound/takes/${id}/file`, provider: "suno", label: null, lufs: null, truePeakDb: null, ...(master === undefined ? {} : { master }) });
  const shelf = [card("st-none"), card("st-has", "has"), card("st-is", "is")];
  const release: Release = releaseOf("rel-00000000000f", "", shelf);
  const props = {
    release,
    read: { source: "real", artist: "", shelf, records: [], channels: [], mvLooks: [] },
    problems: [],
    dispatch: () => undefined,
    track: 0,
    setTrack: () => undefined,
    go: () => undefined,
    session: { state: { releases: [release], openId: release.id }, dispatch: () => undefined, records: [], open: null, pending: [], accept: () => undefined, dismiss: () => undefined, saving: false, notice: null },
  } as unknown as StepProps;
  const html = renderToStaticMarkup(h(StepTracks, props));
  const rows = html.split("<li").slice(1);

  it("draws Master on the take with no master, none on one that has or is one, and marks the master mastered", () => {
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("take=st-none");
    expect(rows[1]).not.toContain("take=st-has");
    expect(rows[2]).not.toContain("take=st-is");
    expect(rows.map((r) => r.includes(">mastered<"))).toEqual([false, false, true]);
  });
});

describe("a cover take added through the wizard", () => {
  it("seeds CC BY-NC as one that starts a release does, so the review warns rights-nc-licence on that track", async () => {
    const first = await seed("st-plain-one");
    const cover = await seed("st-cover-add", { origin: "cover", provider: "local", coverId: "cov-0123456789ab" });
    const made = await createRelease({ takeIds: [first.id], sessionId: null, keepTake: false, by: OP });
    if (!made.ok) throw made.error;
    const rec = made.value;
    // The page sends the shelf card alone; the store reads the take again and adds its cover.
    const added = await applyToRelease({ id: rec.release.id, version: rec.version, act: { kind: "edit", edit: { type: "addTrack", id: rec.release.id, take: shelfTakeOf(cover) } }, by: OP });
    if (!added.ok) throw added.error;
    const stored = await readRelease(rec.release.id);
    if (!stored.ok) throw stored.error;
    const track = stored.value.release.tracks[1];
    expect(track?.takeId).toBe(cover.id);
    expect(track?.rights).toMatchObject({ licence: "cc-by-nc", vendor: "yue2", model: "YuE2", reference: "cover:cov-0123456789ab" });
    const nc = releaseProblems(stored.value.release).filter((p) => p.code === "rights-nc-licence");
    expect(nc).toEqual([{ code: "rights-nc-licence", severity: "warn", at: "track:2" }]);
  });
});

describe("an archived take cannot be put on a release", () => {
  it("is refused by createRelease and by the wizard's add, in the store's words", async () => {
    const keep = await seed("st-here");
    const gone = await seed("st-gone-one");
    const a = await archiveTrack({ store: "take", id: gone.id });
    if (!a.ok) throw a.error;
    const created = await createRelease({ takeIds: [keep.id, gone.id], sessionId: null, keepTake: false, by: OP });
    expect(!created.ok && created.error.message).toBe(`take ${gone.id} is archived`);
    const kept = await createRelease({ takeIds: [gone.id], sessionId: "ses-x", keepTake: true, by: OP });
    expect(!kept.ok && kept.error.message).toBe(`take ${gone.id} is archived`);

    const made = await createRelease({ takeIds: [keep.id], sessionId: null, keepTake: false, by: OP });
    if (!made.ok) throw made.error;
    const add = await applyToRelease({ id: made.value.release.id, version: made.value.version, act: { kind: "edit", edit: { type: "addTrack", id: made.value.release.id, take: shelfTakeOf(gone) } }, by: OP });
    expect(!add.ok && add.error.message).toBe(`take ${gone.id} is archived`);
  });
});

describe("Package after the master stage", () => {
  it("keeps the session and the stage's other params, sets the release, and drops take=", () => {
    const at = packageHref("http://localhost:3144/audio?s=compose&stage=master&take=st-abc&session=ses-1&r=rel-old", "rel-000000000001");
    const q = new URL(at, "http://x").searchParams;
    expect(q.get("stage")).toBe("package");
    expect(q.get("r")).toBe("rel-000000000001");
    expect(q.get("session")).toBe("ses-1");
    expect(q.get("s")).toBe("compose");
    expect(q.has("take")).toBe(false);
  });
});

describe("the master stage draws from the server's peaks", () => {
  it("names the recipe in every state, and its done fixture carries both sides' peaks", () => {
    for (const v of Object.values(MASTER_FIXTURES)) expect(v.recipe).toBe("tone-1");
    const done = MASTER_FIXTURES["done-genre"];
    if (done.state.kind !== "done") throw new Error("not done");
    expect(done.source.peaks).toHaveLength(120);
    expect(done.state.master.peaks).toHaveLength(120);
  });

  it("decodes nothing before Play when both sides carry peaks, and only the side that does not otherwise", () => {
    const peaks = [0.2, 1, 0.5];
    expect(decodeFirst({ href: "/a", gainDb: 0, peaks }, { href: "/b", gainDb: -2, peaks })).toEqual([]);
    expect(decodeFirst({ href: "/a", gainDb: 0, peaks }, { href: "/b", gainDb: -2 })).toEqual(["/b"]);
    expect(decodeFirst({ href: "/a", gainDb: 0, peaks: [] }, null)).toEqual(["/a"]);
    expect(decodeFirst({ href: "/a", gainDb: 0, peaks: null }, { href: "/b", gainDb: 0, peaks })).toEqual(["/a"]);
    expect(drawsItself(null)).toBe(false);
  });
});
