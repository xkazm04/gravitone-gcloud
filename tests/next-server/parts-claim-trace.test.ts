import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ok, type Result } from "@gt/domain/errors";
import type { FramesBoard, PartOp, PartView, ResearchCard } from "@gt/domain/partView";
import { blobStore } from "@gt/kernel/blob";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { writePart } from "@gt/kernel/parts/driver";
import { compose } from "@gt/kernel/records/write";

import { explainerRender } from "../../lib/frames/frames.ts";
import { unitsFromRender } from "../../lib/frames/picture/unit.ts";
import { withBeatIds } from "../../lib/script/effective.ts";
import { BASELINE, type Version } from "../../lib/script/versions.ts";
import { makeRealPart } from "../../app/(studio)/projects/[id]/_part/real.ts";
import { loadPart, opPart, resetParts } from "../../app/(studio)/projects/[id]/_part/fixture.ts";
import { write, type Rec } from "../../app/(studio)/projects/[id]/_part/fixtureLog.ts";
import type { ScriptRec } from "../../app/(studio)/projects/[id]/_part/fixtureScript.ts";
import { TARIFF_RENDERS, tariffSource } from "../../app/(studio)/projects/[id]/_part/fixtureWorld/tariff.ts";
import { resetProduce } from "../../app/(studio)/projects/_port/fixture.ts";

// A CLAIM'S FOOTPRINT ACROSS PARTS (tiger S1). On the quiet tariff's fixture world, the Notebook's
// `uses` for a card equal what each part shows on its own: the beats whose chips cite it in the
// beat document (script use), the frames layers bound to it (picture use), and the seconds of the
// cut's picture clips for those units, each counted independently from the parts' views. Cutting
// the card in Research then holds the cut with a code naming those seconds - on both sides.

const NOW = Date.parse("2026-11-09T09:00:00Z");
const P = "the-quiet-tariff";
const CARD = "f-volume";

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const board = (v: PartView): FramesBoard => {
  if (v.kind !== "frames" || v.data.face === "takes") throw new Error("not a frames board");
  return v.data;
};
const cardOf = (v: PartView, id: string): ResearchCard | undefined => (v.kind === "research" && v.data.face === "notebook" ? v.data.cards.find((c) => c.id === id) : undefined);

/** The beats whose chips cite the card, as the beat document draws them. */
function spokenIn(script: PartView, card: string): string[] {
  if (script.kind !== "script" || script.data.face !== "document") throw new Error("not the beat document");
  const d = script.data;
  const c = d.candidates.find((x) => x.id === d.adopted);
  return (c?.beats ?? []).filter((b) => b.cards.includes(card)).map((b) => b.at);
}
/** The cut's own seconds for the picture clips of the units that cite the card. */
function cutSecondsFor(cut: PartView, units: readonly string[]): number {
  if (cut.kind !== "cut" || cut.data.face !== "timeline") throw new Error("not the cut timeline");
  const s = cut.data.clips.filter((c) => c.track === "video" && units.some((u) => c.id === `pic-${u}`)).reduce((n, c) => n + c.durS, 0);
  return Math.round(s * 10) / 10;
}

describe("fixture: the quiet tariff's claim trace", () => {
  beforeEach(() => {
    resetProduce(NOW);
    resetParts();
  });
  const load = (key: string) => must(loadPart(P, key, NOW));
  const op = (key: string, o: PartOp): PartView => {
    const r = must(opPart(P, key, load(key).rev, o, NOW));
    if (r.kind !== "applied") throw new Error("conflict");
    return r.view;
  };

  it("counts the card's beats, layers and cut seconds as the parts themselves show them, and a descope holds the cut naming the seconds", () => {
    // Script use: an accepted version attributes two beats to the card.
    load("script");
    const rec = globalThis.__gtPartFixture?.script.get(P) as Rec<ScriptRec> | undefined;
    if (rec === undefined) throw new Error("no script record");
    const rid = rec.data.adopted ?? "";
    const v2: Version = { ...BASELINE, id: "v2", label: "Version 2", basedOn: "baseline", createdAt: NOW, engine: "model", beats: { [rid]: rec.data.candidates[0]?.beats ?? [] }, attribution: { [rid]: { "0:26": [CARD], "0:58": [CARD, "steel-man"] } } };
    write(rec, { ...rec.data, staged: v2 }, { label: "recalibrate", by: "job:test", kind: "job", at: NOW });
    op("script", { op: "accept", versionId: "v2" });
    // Picture use: two units carry a figure bound to the card.
    const units = board(load("frames")).units;
    const picked = [units[3], units[5]].flatMap((u) => (u === undefined ? [] : [u.id]));
    for (const unitId of picked) {
      const v = op("frames", { op: "add-text", unitId, role: "figure" });
      const t = board(v).units.find((u) => u.id === unitId)?.layers.filter((l) => l.layer === "text" && l.role === "figure").at(-1);
      if (t === undefined) throw new Error("no figure added");
      op("frames", { op: "bind-fact", unitId, textId: t.id, factId: CARD });
    }

    const uses = cardOf(load("research"), CARD)?.uses;
    const shown = board(load("frames")).units.flatMap((u) => u.layers.filter((l) => l.factId === CARD).map((l) => ({ unitId: u.id, layerId: l.id })));
    expect(uses?.beats).toEqual(spokenIn(load("script"), CARD));
    expect(uses?.beats).toEqual(["0:26", "0:58"]);
    expect(uses?.figures).toEqual(shown);
    expect(uses?.figures).toHaveLength(2);
    const seconds = cutSecondsFor(load("cut"), picked);
    expect(seconds).toBeGreaterThan(0);
    expect(uses?.seconds).toBe(seconds);
    // A card nobody uses carries no footprint.
    expect(cardOf(load("research"), "f-share")?.uses).toBeUndefined();

    op("research", { op: "descope", cardId: CARD });
    const cut = load("cut");
    expect(cut.verdict.state).not.toBe("ready");
    expect(cut.verdict.codes).toContainEqual({ code: "claim-descoped", text: `${seconds}s of the cut rest on descoped ${CARD}` });
  });
});

/* ── the real side: the gate's cut verdict and the editor's agree ──────────── */

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
let kernels: Kernel[] = [];
afterEach(() => {
  for (const k of kernels) k.close();
  kernels = [];
});

describe("real: a descoped card under the cut", () => {
  it("holds the cut with the seconds named, and the Notebook counts the same use", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "gt-trace-"));
    dirs.push(dir);
    const k = must(openKernel(path.join(dir, "k.sqlite")));
    kernels.push(k);
    const store = k.store;
    must(compose(store, { recipe: "film/short-educational-video" }, { kind: "operator", id: "op" }, { id: "p1" }));
    const src = tariffSource();
    const render = withBeatIds(TARIFF_RENDERS[0]!);
    const land = (partId: string, next: Record<string, unknown>) => must(writePart(store, { projectId: "p1", partId, baseRev: "current", act: "land", op: {}, label: "land", by: { kind: "machine", id: "job:test" }, next: () => ok(next) }));
    land("p1/research", { "research-notebook": { topic: "t", notebook: src.notebook, engine: null, followUps: [], revisions: [], source: { kind: src.kind, conclusions: src.conclusions, dimensions: src.dimensions, tags: src.tags, digest: src.digest } }, "research-scope": { scope: { [CARD]: { descoped: true, liked: false, deepen: false } }, confirmed: {}, digest: src.digest } });
    land("p1/script", { "script-versions": { notes: [], accepted: [], candidates: [render], engine: null }, "script-adopted": { renderId: render.id } });
    const units = unitsFromRender(explainerRender(render), render).map((u, i) => ({ ...u, plate: { state: "ready", blob: { sha256: "c".repeat(64), bytes: 7, mime: "image/png" } }, texts: i === 3 ? [...u.texts, { id: "tx", role: "figure", value: "1.3bn", x: 6, y: 60, factId: CARD }] : u.texts }));
    land("p1/frames", { frames: { units, renderId: render.id } });
    const port = makeRealPart({ store: () => ok(store), now: () => NOW, gates: { store: () => ok(store), blobs: () => blobStore(path.join(dir, "blobs")), now: () => NOW } });
    const cut = must(await port.loadPart({ projectId: "p1", key: "cut" }));
    const seconds = cutSecondsFor(cut, [units[3]?.id ?? ""]);
    expect(seconds).toBeGreaterThan(0);
    expect(cut.verdict.codes).toContainEqual({ code: "claim-descoped", text: `${seconds}s of the cut rest on descoped ${CARD}` });
    const research = must(await port.loadPart({ projectId: "p1", key: "research" }));
    expect(cardOf(research, CARD)?.uses).toMatchObject({ figures: [{ unitId: units[3]?.id, layerId: "tx" }], seconds });
  });
});
