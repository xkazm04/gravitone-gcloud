// THE MIX LANE (spark audio-control WP3; app/(studio)/scout/productions/_productions/MixLane*.tsx): its arithmetic, every
// state it can stand in drawn on the server from props, and the port's writes round-tripped through the screen's Server
// Actions on a temp kernel (the session stubbed), plus the fixture side's scripted plan and its refusals. No browser, no
// audio decoded, no vendor; every store is a temp.

import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-mix-lane-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["SCOUT_STORE_DIR"] = path.join(dir, "scout");
  process.env["KNOWHOW_ROOT"] = path.join(dir, "knowhow");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});
const who = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));
vi.mock("../../lib/foundry/scout/concepts.ts", () => ({ keptConcepts: async () => [] }));

import { rmSync } from "node:fs";
import path from "node:path";

import type { ProductionCut } from "@gt/domain/production";
import type { MixPlan } from "@gt/domain/production.mix";
import { closeProcessKernel } from "@gt/kernel/process";

import { mixPlanAction_, mixSetAction_, remixLaunchAction_, sfxCandidatesAction_, sfxPlaceAction_ } from "../../app/(studio)/scout/productions/_port/actions.ts";
import { fixtureMixPlan, fixtureSfx } from "../../app/(studio)/scout/productions/_port/fixtureMix.ts";
import { fixtureProductions } from "../../app/(studio)/scout/productions/_port/fixture.ts";
import type { ProductionsPort } from "../../app/(studio)/scout/productions/_port/contract.ts";
import { CutPanel } from "../../app/(studio)/scout/productions/_productions/AudioCut.tsx";
import { MixDesk, type MixDeskProps } from "../../app/(studio)/scout/productions/_productions/MixLaneDesk.tsx";
import { applyPatch, laneMode, mergePatch, msText, rulerLength, takeStrip } from "../../app/(studio)/scout/productions/_productions/MixLaneModel.ts";
import { kernel } from "../../lib/kernelStore.ts";
import { atCutting, seedEffect, SFX_TAKE } from "./_mixSeed.ts";

const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };

afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

function sigil(): MixPlan {
  const r = fixtureMixPlan("prdn:sigil-run");
  if (!r.ok) throw r.error;
  return r.value;
}

const noop = (): void => undefined;
const CUT: ProductionCut = { id: "cut-1", takes: ["t-1"], format: "trailer", state: "on-board", receipt: "rcpt", at: "2026-11-09T09:00:00Z" } as ProductionCut;

function draw(plan: MixPlan, stage: string, cut: ProductionCut | undefined, extra: Partial<MixDeskProps> = {}): string {
  const strip = takeStrip([{ id: "t-1", durationS: 4 } as never], cut, ["t-1"]);
  const props: MixDeskProps = {
    plan,
    strip,
    mode: laneMode(stage, cut, plan),
    len: rulerLength(plan, strip),
    playhead: 0,
    solo: new Set(),
    sfx: fixtureSfx(),
    video: null,
    acts: { set: noop, reset: noop, solo: noop, remove: noop, playhead: noop, setBus: noop, resetBus: noop, place: noop },
    transport: { state: "idle", clock: 0, failed: null, onToggle: noop, onSeek: noop, onStop: noop },
    render: { mode: "dry", onMode: noop, busy: false, ceiling: "", onCeiling: noop, onRender: noop, onConfirm: noop, onBack: noop },
    ...extra,
  };
  return renderToStaticMarkup(h(MixDesk, props));
}

describe("the lane's arithmetic", () => {
  it("a nudge reads signed in ms, and zero is exactly zero", () => {
    expect(msText(120)).toBe("+120 ms");
    expect(msText(-40)).toBe("−40 ms");
    expect(msText(0)).toBe("0 ms");
  });

  it("merged writes keep what was done last about each key; a removed clip drops its keys", () => {
    const set = { clips: [{ id: "line:archer", kind: "line" as const, roleId: "archer", gainDb: -3, pan: 0.5 }] };
    const both = mergePatch(set, { reset: [{ id: "line:archer", keys: ["gainDb" as const] }] });
    expect(both.clips?.[0]).toEqual({ id: "line:archer", kind: "line", roleId: "archer", pan: 0.5 });
    expect(both.reset).toEqual([{ id: "line:archer", keys: ["gainDb"] }]);
    const again = mergePatch(both, { clips: [{ id: "line:archer", kind: "line", roleId: "archer", gainDb: 2 }] });
    expect(again.clips?.[0]).toMatchObject({ gainDb: 2, pan: 0.5 });
    expect(again.reset).toBeUndefined();
    expect(mergePatch(again, { remove: ["sfx:1"] }).remove).toEqual(["sfx:1"]);
    expect(mergePatch({ bus: { bedDb: -10 } }, { resetBus: ["bedDb"] })).toEqual({ resetBus: ["bedDb"] });
  });

  it("the optimistic plan: a nudge moves the block, a reset returns the key to automatic, a removal drops the row", () => {
    const plan = sigil();
    const moved = applyPatch(plan, { clips: [{ id: "line:archer", kind: "line", roleId: "archer", offsetMs: 220 }] });
    expect(moved.clips[0]?.startS).toBeCloseTo((plan.clips[0]?.startS ?? 0) + 0.1, 6);
    const reset = applyPatch(plan, { reset: [{ id: "line:archer", keys: ["gainDb", "offsetMs"] }] });
    expect(reset.clips[0]).toMatchObject({ gainDb: 0, offsetMs: 0 });
    expect(reset.mix?.clips.find((c) => c.id === "line:archer")?.gainDb).toBeUndefined();
    expect(applyPatch(plan, { remove: ["sfx:1"] }).clips.map((c) => c.id)).toEqual(["line:archer", "line:harbourmaster"]);
  });
});

describe("every state of the lane, drawn", () => {
  it("open over a landed cut: picture, two lines, one effect, the bed; the nudge and the overrides shown; Render offered", () => {
    const html = draw(sigil(), "cutting", CUT);
    expect(html).toContain('data-mix-lane="open"');
    for (const row of ["picture", "line:archer", "line:harbourmaster", "sfx:1", "music", "bus"]) expect(html).toContain(`data-mix-row="${row}"`);
    expect(html).toContain("film-desktop.mp4");
    expect(html).toContain("+120 ms");
    expect(html).toContain("level of The archer back to automatic");
    expect(html).toContain('data-remix="open"');
    expect(html).toContain("Render mix");
    expect(html).toContain('data-sfx-picker="3"');
  });

  it("no cut yet: the lines and the bed over the take strip, and no Render", () => {
    const { picture: _gone, ...plan } = sigil();
    const html = draw({ ...plan, remixRefusal: "production: a remix re-lays a cut; there is none yet" }, "cutting", undefined);
    expect(html).toContain('data-mix-lane="open"');
    expect(html).toContain('data-take="t-1"');
    expect(html).not.toContain("Render mix");
    expect(html).not.toContain("there is none yet");
  });

  it("assembling: read-only - no write control, every fader held", () => {
    const html = draw(sigil(), "cutting", { ...CUT, state: "assembling" });
    expect(html).toContain('data-mix-lane="read-only"');
    expect(html).not.toContain(">Remove<");
    expect(html).not.toContain("back to automatic");
    expect(html).not.toContain('aria-label="sound effect"');
    expect(html).toMatch(/aria-label="level of The archer"[^>]*aria-disabled="true"/);
  });

  it("a dry base: Render refused, the door's sentence verbatim", () => {
    const why = "production: the latest cut is a dry rehearsal; a remix re-lays an assembled picture";
    const { picture: _gone, ...plan } = sigil();
    const html = draw({ ...plan, remixRefusal: why }, "cutting", { ...CUT, state: "rehearsed", dry: true } as ProductionCut);
    expect(html).toContain('data-remix="refused"');
    expect(html).toContain(why);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*Render mix/);
  });

  it("a write refused: the refusal under the lane, verbatim", () => {
    const html = draw(sigil(), "cutting", CUT, { error: "production: a mix is written at audio or cutting, not done" });
    expect(html).toContain("production: a mix is written at audio or cutting, not done");
  });

  it("a failed remix and a superseded cut: the cut panel's pill and the job's sentence", () => {
    const view = fixtureProductions();
    if (!view.ok) throw view.error;
    const entry = view.value.entries.find((e) => e.production.id === "prdn:sigil-run");
    if (entry === undefined) throw new Error("no sigil-run");
    const port = {} as ProductionsPort;
    const at = (cut: ProductionCut) => renderToStaticMarkup(h(CutPanel, { entry: { ...entry, production: { ...entry.production, cut } }, port, act: async () => undefined, onView: noop }));
    const failed = at({ ...CUT, id: "cut-2", state: "failed", remixOf: "cut-1", error: "ffmpeg: lay failed at 0:03 (exit 1)" } as ProductionCut);
    expect(failed).toContain('data-cut-state="failed"');
    expect(failed).toContain("ffmpeg: lay failed at 0:03 (exit 1)");
    expect(at({ ...CUT, state: "superseded" } as ProductionCut)).toContain("superseded by a remix");
  });
});

describe("the port, through the screen's Server Actions", () => {
  let id = "";
  let roleId = "";
  beforeAll(async () => {
    who.current = OWNER;
    seedEffect(path.join(ROOT, "sound"));
    const k = kernel();
    if (!k.ok) throw k.error;
    ({ id, roleId } = await atCutting(k.value.store, "o-lane"));
  });

  it("set and place round-trip: each answers the plan resolved again, and a read agrees", async () => {
    const lineId = `line:${roleId}`;
    const set = await mixSetAction_({ id: id as never, patch: { clips: [{ id: lineId, kind: "line", roleId, gainDb: -4.5, offsetMs: 60 }] } });
    expect(set.ok, JSON.stringify(set)).toBe(true);
    if (!set.ok) return;
    expect(set.value.clips.find((c) => c.id === lineId)).toMatchObject({ gainDb: -4.5, offsetMs: 60 });
    const placed = await sfxPlaceAction_({ id: id as never, takeId: SFX_TAKE, startS: 0.8 });
    expect(placed.ok, JSON.stringify(placed)).toBe(true);
    const read = await mixPlanAction_({ id: id as never });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.value.clips.find((c) => c.kind === "sfx")).toMatchObject({ startS: 0.8 });
    expect(read.value.mix?.clips.map((c) => c.id)).toEqual(expect.arrayContaining([lineId]));
    const sfx = await sfxCandidatesAction_();
    expect(sfx.ok && sfx.value.map((c) => c.takeId)).toContain(SFX_TAKE);
  });

  it("the door refuses a level out of bounds before the store sees it", async () => {
    const r = await mixSetAction_({ id: id as never, patch: { clips: [{ id: `line:${roleId}`, kind: "line", roleId, gainDb: 99 }] } });
    expect(r.ok).toBe(false);
  });

  it("the fixture side: the scripted plan reads, every write is refused with its sentence", async () => {
    process.env["GRAVITONE_PRODUCE_SIDE"] = "fixture";
    try {
      const plan = await mixPlanAction_({ id: "prdn:sigil-run" as never });
      expect(plan.ok && plan.value.clips.map((c) => c.kind)).toEqual(["line", "line", "sfx"]);
      expect(plan.ok && plan.value.music?.kind).toBe("bed");
      const set = await mixSetAction_({ id: "prdn:sigil-run" as never, patch: { bus: { bedDb: -10 } } });
      expect(set.ok).toBe(false);
      expect(set.ok ? "" : set.error.error).toContain("GRAVITONE_PRODUCE_SIDE=fixture");
      const remix = await remixLaunchAction_({ id: "prdn:sigil-run" as never, mode: "dry" });
      expect(remix.ok).toBe(false);
    } finally {
      delete process.env["GRAVITONE_PRODUCE_SIDE"];
    }
  });
});
