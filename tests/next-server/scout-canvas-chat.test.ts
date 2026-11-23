import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Result } from "@gt/domain/errors";

import { acceptProposal, applyView, applyViews } from "../../app/(studio)/scout/canvas/_agent/apply.ts";
import { fixtureThread } from "../../app/(studio)/scout/canvas/_agent/fixtureThread.ts";
import { PIECE_KINDS, type Proposal } from "../../app/(studio)/scout/canvas/_agent/kinds.ts";
import { resolvePlace } from "../../app/(studio)/scout/canvas/_agent/place.ts";
import { CanvasStore } from "../../app/(studio)/scout/canvas/_canvas/store.ts";
import { hereOf } from "../../app/(studio)/scout/canvas/_canvas/ui/chat/here.ts";
import type { ActionResult } from "../../app/_server/actionCore.ts";
import type { CanvasPort } from "../../app/(studio)/scout/canvas/_port/contract.ts";
import { fixtureCanvas } from "../../app/(studio)/scout/canvas/_port/fixture.ts";

// The canvas conversation in the browser (spark canvas-agent), on the FIXTURE side: the scripted thread names the
// fixture scene's real keys, a view op that names nothing here is skipped (never guessed at), and a proposal runs the
// screen's own act - a note proposal accepted is the note on the map. The column itself is captured by cx
// (scout-canvas-chat) and read by the legibility lane.

const wire = <T,>(r: Result<T>): ActionResult<T> => (r.ok ? { ok: true, value: r.value } : { ok: false, error: { error: r.error.message, code: r.error.code } });

/** The fixture side in the action envelope, as the screen's Server Actions hand it over. */
const port: CanvasPort = {
  verdicts: async (i) => wire(await fixtureCanvas.verdicts(i.changes, "operator")),
  undo: async (i) => wire(await fixtureCanvas.undo(i.packet, "operator")),
  commit: async (i) => wire(await fixtureCanvas.commit(i.packets, "operator")),
  note: async (i) => wire(await fixtureCanvas.note(i, "operator")),
  unnote: async (i) => wire(await fixtureCanvas.unnote(i.id)),
  goal: async (i) => wire(await fixtureCanvas.goal(i)),
  pause: async (i) => wire(await fixtureCanvas.pause(i.ref, i.paused, "operator")),
  split: async (i) => wire(await fixtureCanvas.split(i.audience, "operator")),
  audio: async (i) => wire(await fixtureCanvas.audio(i)),
  productions: async () => wire(await fixtureCanvas.productions()),
  cores: async () => wire(await fixtureCanvas.cores()),
  swapPreview: async (i) => wire(await fixtureCanvas.swapPreview(i)),
  swapAccept: async (i) => wire(await fixtureCanvas.swapAccept(i)),
  productionVerdict: async (i) => wire(await fixtureCanvas.productionVerdict(i)),
  songGenre: async (i) => wire(await fixtureCanvas.songGenre(i)),
  songAttach: async (i) => wire(await fixtureCanvas.songAttach(i)),
  songFacts: async (i) => wire(await fixtureCanvas.songFacts(i)),
  songSave: async (i) => wire(await fixtureCanvas.songSave(i)),
  songArchive: async (i) => wire(await fixtureCanvas.songArchive(i)),
  songRestore: async (i) => wire(await fixtureCanvas.songRestore(i)),
  rejectReel: async () => ({ ok: false, error: { error: "the fixture side deletes nothing", code: "refused" } }),
};

async function store(): Promise<CanvasStore> {
  const v = await fixtureCanvas.view();
  if (!v.ok) throw new Error(v.error.message);
  return new CanvasStore(v.value, port);
}

describe("the scripted thread", () => {
  it("holds every piece kind, over places the fixture scene holds, but for the one drawn absent", async () => {
    const st = await store();
    const turns = fixtureThread(st.scene);
    const kinds = new Set(turns.flatMap((t) => (t.from === "agent" ? t.pieces.map((p) => p.kind) : [])));
    expect([...kinds].sort()).toEqual([...PIECE_KINDS].sort());
    const places = turns.flatMap((t) => (t.from === "agent" ? t.pieces.flatMap((p) => (p.kind === "places" ? p.places : [])) : []));
    const absent = places.filter((p) => resolvePlace(st.scene, p) === null).map((p) => p.id);
    expect(absent).toEqual(["video:kids/opera"]);
    const nodes = turns.flatMap((t) => (t.from === "agent" ? t.pieces.flatMap((p) => (p.kind === "media" ? p.nodes : [])) : []));
    expect(nodes.every((id) => st.scene.itemBy.has(id))).toBe(true);
  });
});

describe("view ops", () => {
  it("skips an op whose place resolves to nothing, and applies the rest in order", async () => {
    const st = await store();
    const left = applyViews(st, [
      { op: "lens", lens: "kept" },
      { op: "locate", place: { type: "river", id: "video:kids/opera" } },
      { op: "locate", place: { type: "river", id: "video:kids/comedy" }, sheet: true },
    ]);
    expect(left).toEqual([{ op: "locate", place: { type: "river", id: "video:kids/opera" } }]);
    expect(st.ui.lens).toBe("kept");
    expect(st.ui.sheetOpen).toBe(true);
    expect(hereOf(st)).toMatchObject({ sel: { type: "river", id: "video:kids/comedy" }, sheet: true, lens: "kept" });
  });

  it("sets a lens rather than toggling it: the same op twice leaves it lit", async () => {
    const st = await store();
    expect(applyView(st, { op: "lens", lens: "waits" })).toBe(true);
    expect(applyView(st, { op: "lens", lens: "waits" })).toBe(true);
    expect(st.ui.lens).toBe("waits");
    applyView(st, { op: "lens" });
    expect(st.ui.lens).toBe(null);
  });

  it("refuses a street op on a production the side does not hold", async () => {
    const st = await store();
    expect(applyView(st, { op: "surface", surface: "street", production: "no-such" })).toBe(false);
    expect(applyView(st, { op: "tray", open: true })).toBe(false);
  });
});

describe("accepting a proposal runs the screen's own act", () => {
  it("a note: acts.note files it and the note is on the map", async () => {
    const st = await store();
    const p: Proposal = { id: "p1", verb: "note", input: { kind: "genre", key: "video:kids/comedy", name: "kids / comedy", text: "animals as the straight man", stance: "turn" }, why: "" };
    expect(await acceptProposal(st, p)).toEqual({ outcome: "accepted" });
    expect(st.ui.notes.some((n) => n.key === "video:kids/comedy" && n.text === "animals as the straight man" && n.stance === "turn")).toBe(true);
  });

  it("an empty note fails in the act's own terms, and nothing is filed", async () => {
    const st = await store();
    const before = st.ui.notes.length;
    const o = await acceptProposal(st, { id: "p2", verb: "note", input: { kind: "genre", key: "video:kids/comedy", name: "kids / comedy", text: "", stance: "" }, why: "" });
    expect(o.outcome).toBe("failed");
    expect(st.ui.notes).toHaveLength(before);
  });

  it("a verdict moves the lot; a cleared verdict has no act on the canvas", async () => {
    const st = await store();
    const id = "seed:2026-10-23/sd-005";
    expect(await acceptProposal(st, { id: "p3", verb: "verdicts", input: { changes: [{ node: id, verdict: "keep", reasons: [] }] }, why: "" })).toEqual({ outcome: "accepted" });
    expect(st.scene.itemBy.get(id)?.state).toBe("kept");
    const o = await acceptProposal(st, { id: "p4", verb: "verdicts", input: { changes: [{ node: id, verdict: null, reasons: [] }] }, why: "" });
    expect(o.outcome).toBe("failed");
  });

  it("a pause flips the river only when it is not already there", async () => {
    const st = await store();
    const r = st.scene.rivers.find((x) => x.group === "adult/horror");
    expect(await acceptProposal(st, { id: "p5", verb: "pause", input: { ref: "adult/horror", paused: true }, why: "" })).toEqual({ outcome: "accepted" });
    expect(r?.paused).toBe(true);
    expect(await acceptProposal(st, { id: "p6", verb: "pause", input: { ref: "adult/horror", paused: true }, why: "" })).toEqual({ outcome: "accepted" });
    expect(r?.paused).toBe(true);
  });

  it("a run on a reel with no brief and no choice is not an accept", async () => {
    const st = await store();
    const o = await acceptProposal(st, { id: "p7", verb: "audio", input: { verb: "run", nodes: ["out:2026-10-23/c-90"], toCalendar: true, cadence: 3 }, why: "" });
    expect(o).toEqual({ outcome: "failed", error: "0 of 1 ready to run" });
  });
});
