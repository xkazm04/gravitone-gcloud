// The owner's retention caps of 2026-11-22 (lib/reel/retention.ts, lib/reel/archive.ts, lib/reel/archiveExports.ts),
// on a fake clock. Pinned: a film idle in review 30 days loses its masters and nothing else; a stage the rules do not
// name holds; a released face never really published loses its copies (folder, exports copy and sidecar) 30 days
// after the release keep; a dropped film's copies go at once; a bed - and the sound/ folder of its sources - is never
// deleted without its prompt, and the refusal is said while the rest goes; the working folders go with the masters;
// an exports-root reel copy whose slots are gone, missed or cancelled goes and is recorded in its reel; a second
// deleting sweep finds the lock held and touches nothing.

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-reel-retention-"));
  process.env["REELS_STORE_DIR"] = path.join(dir, "reels");
  process.env["PUBLISH_EXPORTS_DIR"] = path.join(dir, "exports");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";

import { archiveReel, sweepReels } from "../../lib/reel/archive.ts";
import { slugOfExport } from "../../lib/reel/archiveExports.ts";
import { filmSubjectSha, type FilmStage } from "../../lib/reel/film.ts";
import { exportFate, NO_PROMPT, planRetention, strayPlan, type ExportSlot, type FacePublication } from "../../lib/reel/retention.ts";
import type { ReelVerdicts } from "../../lib/reel/store.ts";
import type { FilmRecord, ReelState } from "../../lib/reel/types.ts";

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const DAY = 86_400_000;
const T0 = Date.parse("2026-11-01T00:00:00.000Z");
const iso = (ms: number): string => new Date(ms).toISOString();

const film = (o: Partial<FilmRecord> = {}): FilmRecord => ({
  frames: 300,
  renders: {
    desktop: { file: "film-desktop.mp4", frames: 300, seconds: 10, bytes: 1000, sha: "d".repeat(64), renderedAt: iso(T0) },
    phone: { file: "film-phone.mp4", frames: 150, seconds: 5, bytes: 500, sha: "p".repeat(64), renderedAt: iso(T0) },
  },
  copies: {},
  thumbs: { desktop: ["thumbs/d-01.jpg"], phone: ["thumbs/p-01.jpg"], poster: "poster.jpg" },
  ...o,
});
const copies: FilmRecord["copies"] = {
  desktop: { file: "release-desktop.mp4", seconds: 10, bytes: 300, sha: "a".repeat(64), encodedAt: iso(T0 + DAY), bedSha: "b".repeat(64) },
  phone: { file: "release-phone.mp4", seconds: 5, bytes: 200, sha: "c".repeat(64), encodedAt: iso(T0 + DAY), bedSha: "b".repeat(64) },
};
const bed = { file: "bed.wav", seconds: 12, sha: "b".repeat(64), attachedAt: iso(T0) };
const none = (): undefined => undefined;
const plan = (stage: FilmStage, f: FilmRecord, now: number, o: { pub?: (face: "desktop" | "phone") => FacePublication | undefined; releasedAt?: number } = {}) =>
  planRetention({ film: f, stage, now: new Date(now), published: o.pub ?? none, exportOf: (face) => `reel-x-${face}.mp4`, ...(o.releasedAt === undefined ? {} : { releasedAt: iso(o.releasedAt) }) });
const names = (...a: Parameters<typeof plan>): string[] => plan(...a).due.map((d) => `${d.file}:${d.rule}`);

describe("the caps", () => {
  it("a film idle in review loses its masters at 30 days, and nothing else", () => {
    expect(names("review", film({ copies }), T0 + 29 * DAY).filter((n) => !n.includes("mix"))).toEqual([]);
    expect(names("review", film(), T0 + 30 * DAY)).toEqual(["film-desktop.mp4:master-30d-idle", "film-phone.mp4:master-30d-idle"]);
  });

  it("a stage the rules do not name holds every master", () => {
    expect(names("cut" as FilmStage, film(), T0 + 400 * DAY)).toEqual([]);
  });

  it("a released face never really published loses its copies, export and sidecar 30 days after the release keep", () => {
    const f = film({ copies, bed: { ...bed, prompt: { style: "dark ambient" } } });
    const at = { releasedAt: T0 + DAY };
    expect(names("released", f, T0 + 30 * DAY, at).filter((n) => n.includes("release-30d"))).toEqual([]);
    const dry = (): FacePublication => ({ at: iso(T0 + 2 * DAY), dry: true });
    const due = names("released", f, T0 + 31 * DAY, { ...at, pub: dry });
    expect(due).toEqual(expect.arrayContaining(["release-desktop.mp4:release-30d-unpublished", "exports:reel-x-desktop.mp4:release-30d-unpublished", "exports:reel-x-desktop.json:release-30d-unpublished", "release-phone.mp4:release-30d-unpublished", "bed.wav:bed-with-cut"]));
    // A face that really went out keeps the 3-day rule; the other face its own cap.
    const desktop = (face: "desktop" | "phone"): FacePublication | undefined => (face === "desktop" ? { at: iso(T0 + 29 * DAY), dry: false } : undefined);
    const mixed = names("released", f, T0 + 31 * DAY, { ...at, pub: desktop });
    expect(mixed).not.toContain("release-desktop.mp4:release-30d-unpublished");
    expect(mixed).toContain("release-phone.mp4:release-30d-unpublished");
  });

  it("a dropped film's copies and exports go at once, and an export it never landed is no loss", () => {
    const due = plan("dropped", film({ copies }), T0 + DAY).due;
    expect(due.map((d) => `${d.file}:${d.rule}`)).toEqual(expect.arrayContaining(["release-desktop.mp4:dropped", "exports:reel-x-desktop.mp4:dropped", "release-phone.mp4:dropped"]));
    expect(due.find((d) => d.file === "exports:reel-x-desktop.mp4")?.bytes).toBe(0);
  });

  it("a bed without its prompt is refused, said, and the cuts still go", () => {
    const p = plan("dropped", film({ copies, bed }), T0 + DAY);
    expect(p.due.map((d) => d.file)).toContain("release-desktop.mp4");
    expect(p.due.map((d) => d.file)).not.toContain("bed.wav");
    expect(p.refused).toEqual([{ file: "bed.wav", rule: "bed-with-cut", reason: NO_PROMPT }]);
  });

  it("the working folders wait for both masters, and sound/ for the bed's prompt", () => {
    const present = ["stills/", "reel:review/", "reel:_ws/", "reel:sound/", "still-1920x1080.png", "still.png", "poster.jpg"];
    expect(strayPlan(film(), new Set(["film-desktop.mp4"]), present).due).toEqual([]);
    const both = new Set(["film-desktop.mp4", "film-phone.mp4"]);
    const bare = strayPlan(film(), both, present);
    expect(bare.due.map((d) => d.file).sort()).toEqual(["reel:_ws/", "reel:review/", "still-1920x1080.png", "still.png", "stills/"]);
    expect(bare.refused.map((r) => r.file)).toEqual(["reel:sound/"]);
    expect(strayPlan(film({ bed: { ...bed, prompt: { style: "x" } } }), both, present).due.map((d) => d.file)).toContain("reel:sound/");
  });

  it("an exports-root copy's fate is its slots'", () => {
    const now = new Date(T0 + 10 * DAY);
    const s = (state: string, o: Partial<ExportSlot> = {}): ExportSlot => ({ state, dry: false, ...o });
    expect(exportFate([], iso(T0 + 10 * DAY - 3_600_000), now)).toBeUndefined();
    expect(exportFate([], iso(T0), now)).toBe("export-orphaned");
    expect(exportFate([s("missed"), s("cancelled")], iso(T0 + 10 * DAY), now)).toBe("export-orphaned");
    for (const held of ["scheduled", "publishing", "failed"]) expect(exportFate([s("missed"), s(held)], iso(T0), now)).toBeUndefined();
    expect(exportFate([s("published", { publishedAt: iso(T0 + 9 * DAY) })], iso(T0), now)).toBeUndefined();
    expect(exportFate([s("published", { publishedAt: iso(T0 + 6 * DAY) })], iso(T0), now)).toBe("cut-3d-published");
    expect(exportFate([s("published", { dry: true })], iso(T0), now)).toBeUndefined();
    expect(exportFate([s("published", { dry: true })], iso(T0 - 25 * DAY), now)).toBe("release-30d-unpublished");
  });

  it("an export id names its reel by the longest slug", () => {
    const slugs = ["sun", "sun-and-wind"];
    expect(slugOfExport("reel-sun-and-wind-phone", slugs)).toBe("sun-and-wind");
    expect(slugOfExport("reel-sun-desktop-r2", slugs)).toBe("sun");
    expect(slugOfExport("reel-sun-and-wind-desktop-0a1b2c3d", slugs)).toBe("sun-and-wind");
    expect(slugOfExport("reel-gone-phone", slugs)).toBeUndefined();
  });
});

describe("the sweep", () => {
  const reels = path.join(ROOT, "reels");
  const exportsDir = path.join(ROOT, "exports");
  const touch = (abs: string, bytes: number): void => {
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, Buffer.alloc(bytes, 1));
  };
  const seed = (slug: string, f: FilmRecord, verdicts: ReelVerdicts): string => {
    const dir = path.join(reels, slug);
    mkdirSync(path.join(dir, "film"), { recursive: true });
    const state: ReelState = { v: 1, slug, stage: "idea", idea: { title: slug, hook: "Who?", path: "A test reel whose files the retention sweep takes, cap by cap." }, cuts: {}, film: f, updatedAt: iso(T0) };
    writeFileSync(path.join(dir, "reel.json"), JSON.stringify(state));
    writeFileSync(path.join(dir, "verdicts.json"), JSON.stringify(verdicts));
    return dir;
  };
  const saved = (slug: string): ReelState => JSON.parse(readFileSync(path.join(reels, slug, "reel.json"), "utf8")) as ReelState;

  it("an idle film loses its masters and working folders, keeps its poster, thumbs and sources without a prompt", async () => {
    const dir = seed("idle", film(), { v: 1, stops: {} });
    const fd = path.join(dir, "film");
    for (const [rel, bytes] of [["film/film-desktop.mp4", 1000], ["film/film-phone.mp4", 500], ["film/still.png", 40], ["film/poster.jpg", 20], ["film/thumbs/d-01.jpg", 10], ["review/mix-desktop.mp4", 90], ["_ws/author/out/x.js", 5], ["sound/bed-a1.wav", 70]] as const) touch(path.join(dir, rel), bytes);
    const r = await archiveReel("idle", { now: new Date(T0 + 31 * DAY), publication: none });
    expect(r.error).toBeUndefined();
    expect(r.deleted.map((d) => `${d.file}:${d.rule}`).sort()).toEqual(["film-desktop.mp4:master-30d-idle", "film-phone.mp4:master-30d-idle", "reel:_ws/:stray-with-masters", "reel:review/:stray-with-masters", "still.png:stray-with-masters"]);
    expect(r.deleted.find((d) => d.file === "reel:review/")?.bytes).toBe(90);
    expect(r.refused.map((x) => x.file)).toEqual(["reel:sound/"]);
    for (const keep of ["poster.jpg", "thumbs/d-01.jpg"]) expect(existsSync(path.join(fd, keep)), keep).toBe(true);
    expect(existsSync(path.join(dir, "sound", "bed-a1.wav"))).toBe(true);
    expect(existsSync(path.join(dir, "review"))).toBe(false);
    expect(saved("idle").film?.archived?.map((a) => a.file)).toEqual(expect.arrayContaining(["film-desktop.mp4", "reel:review/"]));
  });

  it("sweeps the exports root's orphans into their reel's record, keeps what a slot still needs, and refuses a second sweep", async () => {
    const f = film({ copies });
    const v: ReelVerdicts = { v: 1, stops: { film: { verdict: "keep", reasons: [], by: "operator", at: iso(T0), of: filmSubjectSha(f, "film") ?? "", round: 1 } } };
    seed("orph", f, v);
    const old = new Date(T0);
    for (const n of ["reel-orph-desktop.mp4", "reel-orph-desktop.json", "reel-orph-phone.mp4", "reel-ghost-phone.mp4", "reel-orph-phone.partial.mp4"]) {
      touch(path.join(exportsDir, n), 30);
      utimesSync(path.join(exportsDir, n), old, old);
    }
    const slots = (id: string): ExportSlot[] => (id === "reel-orph-phone" ? [{ state: "scheduled", dry: false }] : id === "reel-ghost-phone" ? [{ state: "missed", dry: false }] : []);

    writeFileSync(path.join(reels, ".archive.lock"), JSON.stringify({ pid: 1 }));
    const busy = await sweepReels({ now: new Date(T0 + 5 * DAY), publication: none, exportSlots: slots });
    expect(busy.busy).toBeDefined();
    expect(existsSync(path.join(exportsDir, "reel-orph-desktop.mp4"))).toBe(true);
    const dry = await sweepReels({ now: new Date(T0 + 5 * DAY), dry: true, publication: none, exportSlots: slots });
    expect(dry.exports.deleted.map((x) => x.file.file).sort()).toEqual(["exports:reel-ghost-phone.mp4", "exports:reel-orph-desktop.json", "exports:reel-orph-desktop.mp4"]);
    rmSync(path.join(reels, ".archive.lock"));

    const r = await sweepReels({ now: new Date(T0 + 5 * DAY), publication: none, exportSlots: slots });
    expect(r.busy).toBeUndefined();
    expect(r.exports.deleted.map((x) => `${x.slug ?? "-"}:${x.file.file}:${x.file.rule}`).sort()).toEqual(["-:exports:reel-ghost-phone.mp4:export-orphaned", "orph:exports:reel-orph-desktop.json:export-orphaned", "orph:exports:reel-orph-desktop.mp4:export-orphaned"]);
    for (const kept of ["reel-orph-phone.mp4", "reel-orph-phone.partial.mp4"]) expect(existsSync(path.join(exportsDir, kept)), kept).toBe(true);
    expect(saved("orph").film?.archived?.filter((a) => a.file.startsWith("exports:")).map((a) => a.file).sort()).toEqual(["exports:reel-orph-desktop.json", "exports:reel-orph-desktop.mp4"]);
    expect(existsSync(path.join(reels, ".archive.lock"))).toBe(false);
  });
});
