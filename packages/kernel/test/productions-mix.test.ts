import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { parseJsonAt } from "@gt/domain/door";
import type { Actor } from "@gt/domain/event";
import type { ProductionBoard } from "@gt/domain/production";
import type { MixClip } from "@gt/domain/production.mix";

import { eventsMigrations } from "../src/events.ts";
import { migrate } from "../src/migrate.ts";
import { judgeCutIn, landCutIn, openCutIn, refusalOfCut } from "../src/productions/audio.ts";
import { nextSfxClipId, setMixIn, supersedeCutIn } from "../src/productions/mix.ts";
import { productionMigrations } from "../src/productions/schema.ts";
import { cutsOnBoard, readCut, readProduction, startProductionIn } from "../src/productions/store.ts";
import { openStore, type Store } from "../src/store.ts";
import { must, scratch, steppingClock, templateStores } from "./helpers.ts";

// A PRODUCTION'S MIX (spark audio-control WP1): migration 5 carries a v4 store's cuts across the rebuild with their
// triggers; the mix is the operator's or an agent's, merged and bounded; a remix re-lays a cut that exists and leaves the
// one waiting on the Board `superseded`, off the pile.

const clock = steppingClock("2026-12-13T01:00:00.000Z");
const tpl = templateStores([eventsMigrations, productionMigrations], { clock });
const tmp = scratch("prdn-mix");
afterAll(() => {
  tpl.dispose();
  tmp.dispose();
});

const OPERATOR: Actor = { kind: "operator", id: "owner" };
const AGENT: Actor = { kind: "agent", id: "athena" };
const MACHINE: Actor = { kind: "machine", id: "worker" };
const BOARD: ProductionBoard = { logline: "A bell rings, then time runs backward.", aspect: "16:9", panels: [{ id: "panel-1", beat: "the strike", prompt: "a bell", still: { sha256: "a".repeat(64), bytes: 4, mime: "image/png" } }] };
const ROLES = JSON.stringify([
  { id: "ringer", name: "The Ringer", brief: "an old bell ringer" },
  { id: "child", name: "The Child", brief: "a child on the stair" },
]);
const AUDIO = JSON.stringify({ voice: "dub", music: "none", decidedAt: "2026-12-13T00:00:00.000Z", decidedBy: "owner" });

const refused = (r: { ok: boolean; error?: { code: string; message: string } }) => (r.ok ? "ok" : `${r.error?.code}: ${r.error?.message}`);
const eventsOf = (s: Store, type: string) => must(s.read((r) => r.all("SELECT actor_kind, data FROM events WHERE type = ? ORDER BY seq", type))).map((e) => ({ actor: e["actor_kind"], data: must(parseJsonAt("event data", z.record(z.string(), z.unknown()), String(e["data"]))) }));

/** A production at `stage` with two roles and an audio decision. The walk there is productions.test.ts's; here the head is set. */
function at(stage: "accepted" | "hero" | "audio" | "cutting"): { s: Store; id: string } {
  const s = tpl.fresh();
  const p = must(s.tx((t) => startProductionIn(t, { source: { kind: "episode", ref: "F1-11" }, title: "The Pour", board: BOARD }, OPERATOR)));
  must(s.tx((t) => t.run("UPDATE productions SET stage = ?, roles = ?, audio = ? WHERE id = ?", stage, ROLES, AUDIO, p.id)));
  return { s, id: p.id };
}

const NEW_CUT = { format: "trailer" as const, takes: ["take-1"], receipt: "rcpt:1", jobId: "job:cut-1", dry: false };
const onBoard = (n: number) => ({ state: "on-board" as const, video: `/api/blob/${String(n).repeat(64).slice(0, 64)}?type=video/mp4`, packetId: `pkt:final:x/cut-${n}`, durationS: 30 });

function cutOnBoard(s: Store, id: string): void {
  must(s.tx((t) => openCutIn(t, id, NEW_CUT, OPERATOR)));
  must(s.tx((t) => landCutIn(t, id, "cut-1", onBoard(1), MACHINE)));
}

describe("migration 5", () => {
  it("applies on an empty store: the mix column, a superseded cut, a remix's base", () => {
    const s = tpl.fresh();
    const cols = (table: string) => must(s.read((r) => r.all(`SELECT name FROM pragma_table_info('${table}')`))).map((c) => c["name"]);
    expect(cols("productions")).toContain("mix");
    expect(cols("production_cuts")).toContain("remix_of");
    const triggers = must(s.read((r) => r.all("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'production_cuts' ORDER BY name"))).map((x) => x["name"]);
    expect(triggers).toEqual(["production_cuts_fixed", "production_cuts_never_deleted"]);
  });

  it("carries a v4 store's cut across the rebuild with every column, and its triggers still fire", () => {
    const file = path.join(tmp.dir, "v4.sqlite");
    const v4 = { module: productionMigrations.module, steps: productionMigrations.steps.slice(0, 4) };
    const s = must(openStore(file, { clock }));
    must(migrate(s, [eventsMigrations, v4], { snapshotDir: tmp.dir }));
    must(s.tx((t) => t.run("INSERT INTO productions (id, title, source_kind, source_ref, stage, board, started_at, started_by_kind, started_by, roles, audio) VALUES ('prdn:old', 'Old', 'episode', 'F1-1', 'cutting', ?, '2026-12-01T00:00:00.000Z', 'operator', 'owner', ?, ?)", JSON.stringify(BOARD), ROLES, AUDIO)));
    must(s.tx((t) => t.run("INSERT INTO production_cuts (production_id, id, n, format, state, takes, receipt, job_id, dry, packet_id, video, error, duration_s, note, at, judged_at, judged_by) VALUES ('prdn:old', 'cut-1', 1, 'music-clip', 'on-board', '[\"take-2\"]', 'rcpt:9', 'job:9', 0, 'pkt:final:prdn:old/cut-1', '/api/blob/v', NULL, 41.5, 'first', '2026-12-02T00:00:00.000Z', NULL, NULL)")));
    const before = must(s.read((r) => r.get("SELECT * FROM production_cuts")));
    const report = must(migrate(s, [eventsMigrations, productionMigrations], { snapshotDir: tmp.dir }));
    expect(report.applied).toEqual([{ module: "productions", version: 5 }]);
    expect(must(s.read((r) => r.get("SELECT * FROM production_cuts")))).toEqual({ ...before, remix_of: null });
    expect(refused(s.tx((t) => t.run("UPDATE production_cuts SET format = 'trailer' WHERE id = 'cut-1'")))).toMatch(/a cut is fixed when it is launched/);
    expect(refused(s.tx((t) => t.run("UPDATE production_cuts SET remix_of = 'cut-9' WHERE id = 'cut-1'")))).toMatch(/a cut is fixed when it is launched/);
    expect(refused(s.tx((t) => t.run("DELETE FROM production_cuts WHERE id = 'cut-1'")))).toMatch(/a cut is never deleted/);
    expect(refused(s.tx((t) => t.run("UPDATE productions SET mix = '[]' WHERE id = 'prdn:old'")))).toMatch(/CHECK constraint failed/);
    const p = must(s.read((r) => readProduction(r, "prdn:old")));
    expect(p?.cut).toMatchObject({ id: "cut-1", state: "on-board", format: "music-clip", takes: ["take-2"], durationS: 41.5, note: "first" });
    expect(p?.cut?.remixOf).toBeUndefined();
    expect(p?.mix).toBeUndefined();
    s.close();
  });
});

describe("setMixIn", () => {
  type Knobs = Partial<Pick<MixClip, "gainDb" | "pan" | "offsetMs" | "mute" | "preset">>;
  const line = (roleId: string, extra: Knobs = {}) => ({ id: `line:${roleId}`, kind: "line" as const, roleId, ...extra });
  const sfx = (n: number, extra: Knobs = {}) => ({ id: `sfx:${n}`, kind: "sfx" as const, takeId: `sfx-take-${n}`, startS: 2 * n, ...extra });

  it("is the operator's or an agent's, never the machine's, and one event per write", () => {
    const { s, id } = at("audio");
    const m = must(s.tx((t) => setMixIn(t, id, { clips: [line("ringer", { gainDb: -3 })] }, OPERATOR)));
    expect(m).toMatchObject({ clips: [{ id: "line:ringer", gainDb: -3 }], bus: {}, updatedBy: "owner" });
    const a = must(s.tx((t) => setMixIn(t, id, { clips: [line("child", { pan: 0.5 })] }, AGENT)));
    expect(a.updatedBy).toBe("athena");
    expect(a.clips.map((c) => c.id)).toEqual(["line:ringer", "line:child"]);
    expect(refused(s.tx((t) => setMixIn(t, id, { clips: [line("child", { mute: true })] }, MACHINE)))).toBe("refused: production: only the operator or an agent sets the mix (machine worker tried)");
    expect(eventsOf(s, "production.mix")).toEqual([
      { actor: "operator", data: { changed: ["line:ringer"], removed: [], bus: false } },
      { actor: "agent", data: { changed: ["line:child"], removed: [], bus: false } },
    ]);
    expect(must(s.read((r) => readProduction(r, id)))?.mix).toEqual(a);
  });

  it("is set at audio or cutting only", () => {
    for (const stage of ["accepted", "hero"] as const) {
      const { s, id } = at(stage);
      expect(refused(s.tx((t) => setMixIn(t, id, { bus: { bedDb: -12 } }, OPERATOR)))).toBe(`refused: production: ${id} is at ${stage}; the mix is set at audio or cutting`);
      expect(eventsOf(s, "production.mix")).toEqual([]);
    }
    const { s, id } = at("cutting");
    expect(refused(s.tx((t) => setMixIn(t, id, { bus: { bedDb: -12 } }, OPERATOR)))).toBe("ok");
  });

  it("merges a clip by id: present keys replace, the rest stay", () => {
    const { s, id } = at("audio");
    must(s.tx((t) => setMixIn(t, id, { clips: [line("ringer", { gainDb: -3, pan: -0.5, preset: "radio" })] }, OPERATOR)));
    const m = must(s.tx((t) => setMixIn(t, id, { clips: [line("ringer", { gainDb: 2, mute: true })] }, OPERATOR)));
    expect(m.clips).toEqual([{ id: "line:ringer", kind: "line", roleId: "ringer", gainDb: 2, pan: -0.5, preset: "radio", mute: true }]);
  });

  it("resets listed keys to automatic by omitting them", () => {
    const { s, id } = at("audio");
    must(s.tx((t) => setMixIn(t, id, { clips: [line("ringer", { gainDb: -3, pan: -0.5, offsetMs: 120 })] }, OPERATOR)));
    const m = must(s.tx((t) => setMixIn(t, id, { reset: [{ id: "line:ringer", keys: ["gainDb", "offsetMs"] }] }, OPERATOR)));
    expect(m.clips).toEqual([{ id: "line:ringer", kind: "line", roleId: "ringer", pan: -0.5 }]);
    expect(Object.keys(m.clips[0] ?? {})).not.toContain("gainDb");
    expect(refused(s.tx((t) => setMixIn(t, id, { reset: [{ id: "line:child", keys: ["pan"] }] }, OPERATOR)))).toBe(`not-found: production: ${id}'s mix has no line:child to reset`);
    expect(eventsOf(s, "production.mix").at(-1)?.data).toEqual({ changed: ["line:ringer"], removed: [], bus: false });
  });

  it("removes a clip, and refuses one it does not hold", () => {
    const { s, id } = at("cutting");
    must(s.tx((t) => setMixIn(t, id, { clips: [sfx(1), sfx(2, { gainDb: -6 })] }, AGENT)));
    const m = must(s.tx((t) => setMixIn(t, id, { remove: ["sfx:1"] }, AGENT)));
    expect(m.clips.map((c) => c.id)).toEqual(["sfx:2"]);
    expect(refused(s.tx((t) => setMixIn(t, id, { remove: ["sfx:7"] }, AGENT)))).toBe(`not-found: production: ${id}'s mix has no sfx:7 to remove`);
    expect(eventsOf(s, "production.mix").map((e) => e.data)).toEqual([
      { changed: ["sfx:1", "sfx:2"], removed: [], bus: false },
      { changed: [], removed: ["sfx:1"], bus: false },
    ]);
  });

  it("merges the bus key by key, and resetBus returns a key to automatic", () => {
    const { s, id } = at("audio");
    must(s.tx((t) => setMixIn(t, id, { bus: { duck: { ratio: 6, attackMs: 10, releaseMs: 400 }, bedDb: -14 } }, OPERATOR)));
    const m = must(s.tx((t) => setMixIn(t, id, { bus: { loudness: { lufs: -16, tpDb: -1 } } }, OPERATOR)));
    expect(m.bus).toEqual({ duck: { ratio: 6, attackMs: 10, releaseMs: 400 }, bedDb: -14, loudness: { lufs: -16, tpDb: -1 } });
    const r = must(s.tx((t) => setMixIn(t, id, { resetBus: ["duck", "bedDb"] }, OPERATOR)));
    expect(r.bus).toEqual({ loudness: { lufs: -16, tpDb: -1 } });
    expect(eventsOf(s, "production.mix").map((e) => e.data["bus"])).toEqual([true, true, true]);
  });

  it("refuses an out-of-range gain and a role the production does not have, writing nothing", () => {
    const { s, id } = at("audio");
    expect(refused(s.tx((t) => setMixIn(t, id, { clips: [line("ringer", { gainDb: 13 })] }, OPERATOR)))).toMatch(/^invalid: /);
    expect(refused(s.tx((t) => setMixIn(t, id, { clips: [line("ghost")] }, OPERATOR)))).toBe(`refused: production: ${id} has no role ghost; a line clip names one of its roles`);
    expect(must(s.read((r) => readProduction(r, id)))?.mix).toBeUndefined();
    expect(eventsOf(s, "production.mix")).toEqual([]);
  });

  it("names the next free effect id", () => {
    expect(nextSfxClipId(undefined)).toBe("sfx:1");
    const { s, id } = at("audio");
    const m = must(s.tx((t) => setMixIn(t, id, { clips: [line("ringer"), sfx(1), sfx(4)] }, OPERATOR)));
    expect(nextSfxClipId(m)).toBe("sfx:5");
  });
});

describe("a remix's cut", () => {
  it("opens over a cut waiting on the Board, naming its base; the base stays on-board until superseded", () => {
    const { s, id } = at("cutting");
    cutOnBoard(s, id);
    expect(refused(s.tx((t) => openCutIn(t, id, { ...NEW_CUT, jobId: "job:cut-2" }, OPERATOR)))).toBe(`refused: production: cut-1 is on the Board; it is judged before the next`);
    const remix = must(s.tx((t) => openCutIn(t, id, { ...NEW_CUT, jobId: "job:remix", remixOf: "cut-1" }, AGENT)));
    expect(remix).toMatchObject({ id: "cut-2", state: "assembling", remixOf: "cut-1" });
    expect(must(s.read((r) => readCut(r, id, "cut-1")))?.state).toBe("on-board");
    expect(must(s.read((r) => readProduction(r, id)))?.cut).toMatchObject({ id: "cut-2", remixOf: "cut-1" });
    expect(eventsOf(s, "production.cut").at(-1)?.data).toMatchObject({ cut: "cut-2", state: "assembling", remixOf: "cut-1" });
  });

  it("is refused while a cut assembles, before any cut, and away from cutting", () => {
    const { s, id } = at("cutting");
    expect(refused(s.tx((t) => openCutIn(t, id, { ...NEW_CUT, remixOf: "cut-1" }, OPERATOR)))).toBe("refused: production: a remix re-lays a cut; there is none yet");
    must(s.tx((t) => openCutIn(t, id, NEW_CUT, OPERATOR)));
    expect(refused(s.tx((t) => openCutIn(t, id, { ...NEW_CUT, jobId: "job:remix", remixOf: "cut-1" }, OPERATOR)))).toBe("refused: production: cut-1 is still assembling; it lands before a remix");
    const p = must(s.read((r) => readProduction(r, id)));
    if (p === undefined) throw new Error("no production");
    expect(refusalOfCut({ ...p, stage: "audio" }, { remix: true })).toBe("production: a remix is launched at cutting, not audio");
  });

  it("opens over a judged, failed or rehearsed cut, and names a base that exists", () => {
    const { s, id } = at("cutting");
    must(s.tx((t) => openCutIn(t, id, NEW_CUT, OPERATOR)));
    must(s.tx((t) => landCutIn(t, id, "cut-1", { state: "failed", error: "ffmpeg exited 1" }, MACHINE)));
    expect(refused(s.tx((t) => openCutIn(t, id, { ...NEW_CUT, remixOf: "cut-7" }, OPERATOR)))).toBe(`not-found: production: ${id} has no cut-7 to remix`);
    expect(refused(s.tx((t) => openCutIn(t, id, { ...NEW_CUT, remixOf: "cut-1" }, OPERATOR)))).toBe("ok");
    const p = must(s.read((r) => readProduction(r, id)));
    if (p?.cut === undefined) throw new Error("no cut");
    for (const state of ["approved", "returned", "rehearsed", "superseded", "on-board"] as const) expect(refusalOfCut({ ...p, cut: { ...p.cut, state } }, { remix: true })).toBeUndefined();
  });

  it("leaves a cut without remixOf launching as before", () => {
    const { s, id } = at("cutting");
    const c = must(s.tx((t) => openCutIn(t, id, NEW_CUT, OPERATOR)));
    expect(c.remixOf).toBeUndefined();
    expect(eventsOf(s, "production.cut")[0]?.data).toEqual({ cut: "cut-1", state: "assembling", format: "trailer", jobId: "job:cut-1", dry: false });
    const p = must(s.read((r) => readProduction(r, id)));
    if (p === undefined) throw new Error("no production");
    expect(refusalOfCut({ ...p, audio: undefined, cut: undefined })).toBe("production: the audio decision comes before the final cut");
  });
});

describe("supersedeCutIn", () => {
  it("moves an on-board cut to superseded, keeping what the Board was shown, and takes it off the pile", () => {
    const { s, id } = at("cutting");
    cutOnBoard(s, id);
    must(s.tx((t) => openCutIn(t, id, { ...NEW_CUT, jobId: "job:remix", remixOf: "cut-1" }, AGENT)));
    expect(must(s.read((r) => cutsOnBoard(r))).map((x) => x.cut.id)).toEqual(["cut-1"]);
    must(s.tx((t) => landCutIn(t, id, "cut-2", onBoard(2), MACHINE)));
    const old = must(s.tx((t) => supersedeCutIn(t, id, "cut-1", "cut-2", MACHINE)));
    expect(old).toMatchObject({ id: "cut-1", state: "superseded", video: onBoard(1).video, packetId: onBoard(1).packetId });
    expect(eventsOf(s, "production.cut").at(-1)).toEqual({ actor: "machine", data: { cut: "cut-1", state: "superseded", by: "cut-2" } });
    // lib/decision/v1/sources/final.ts finalPiles lists exactly cutsOnBoard(r): the superseded cut is off the pile.
    expect(must(s.read((r) => cutsOnBoard(r))).map((x) => x.cut.id)).toEqual(["cut-2"]);
    expect(refused(s.tx((t) => judgeCutIn(t, id, "cut-1", "approved", OPERATOR)))).toBe("refused: production: cut-1 is superseded; it is not waiting on the Board");
  });

  it("leaves an approved cut as it is, with no event", () => {
    const { s, id } = at("cutting");
    cutOnBoard(s, id);
    must(s.tx((t) => judgeCutIn(t, id, "cut-1", "approved", OPERATOR)));
    must(s.tx((t) => t.run("UPDATE productions SET stage = 'cutting' WHERE id = ?", id)));
    must(s.tx((t) => openCutIn(t, id, { ...NEW_CUT, jobId: "job:remix", remixOf: "cut-1" }, OPERATOR)));
    const n = eventsOf(s, "production.cut").length;
    const same = must(s.tx((t) => supersedeCutIn(t, id, "cut-1", "cut-2", MACHINE)));
    expect(same.state).toBe("approved");
    expect(eventsOf(s, "production.cut")).toHaveLength(n);
  });

  it("refuses a cut or a successor that is not there", () => {
    const { s, id } = at("cutting");
    cutOnBoard(s, id);
    expect(refused(s.tx((t) => supersedeCutIn(t, id, "cut-9", "cut-1", MACHINE)))).toBe(`not-found: production: ${id} has no cut-9`);
    expect(refused(s.tx((t) => supersedeCutIn(t, id, "cut-1", "cut-2", MACHINE)))).toBe(`not-found: production: ${id} has no cut-2 to supersede cut-1 with`);
    expect(must(s.read((r) => readCut(r, id, "cut-1")))?.state).toBe("on-board");
  });
});
