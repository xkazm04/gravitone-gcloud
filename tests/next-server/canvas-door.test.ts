// THE CANVAS TURN DOOR (app/(studio)/scout/canvas/_agent/door.ts; spark canvas-agent WP-1), over the scene the screen
// builds from the FIXTURE side's one CanvasView: a user turn is whole or refused; an agent turn keeps what parses and
// resolves on the live map, names each cut by position, and has its tally rows filled by the server.
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Nothing here may open the operator's store: the fixture side is in memory, and any read lands in a temp file.
vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  process.env["GRAVITONE_STORE_PATH"] = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gt-canvas-door-")), "kernel.sqlite");
  process.env["GRAVITONE_PRODUCE_SIDE"] = "fixture";
});

import { parseAgentTurn, parseUserTurn, TURN_BOUNDS } from "../../app/(studio)/scout/canvas/_agent/door.ts";
import { SPENDS } from "../../app/(studio)/scout/canvas/_agent/kinds.ts";
import { tallyRows } from "../../app/(studio)/scout/canvas/_agent/tally.ts";
import { buildScene } from "../../app/(studio)/scout/canvas/_canvas/scene/index.ts";
import type { Scene } from "../../app/(studio)/scout/canvas/_canvas/scene/types.ts";
import { fixtureCanvas } from "../../app/(studio)/scout/canvas/_port/fixture.ts";

const AT = "2026-11-21T10:00:00.000Z";
const HERE = { level: 1, cam: { x: 0, y: 0, z: 0.62 }, sel: null, sheet: false, lens: null };

let scene: Scene;
beforeAll(async () => {
  const v = await fixtureCanvas.view();
  const ps = await fixtureCanvas.productions();
  if (!v.ok) throw v.error;
  scene = buildScene(v.value, ps.ok ? ps.value.productions : []);
});

const agent = (pieces: unknown[], extra: Record<string, unknown> = {}) => ({ id: "a-1", from: "agent", at: AT, pieces, ...extra });
const anItem = () => {
  const it = scene.items.find((x) => x.node !== null);
  if (it === undefined) throw new Error("the fixture has no graph node");
  return it;
};
const aReel = () => {
  const it = scene.reels[0];
  if (it === undefined) throw new Error("the fixture has no reel");
  return it;
};

describe("parseUserTurn: whole or refused", () => {
  it("takes a turn with text, a here and nothing selected", () => {
    const r = parseUserTurn({ id: "u-1", from: "user", at: AT, text: "what waits on me?", here: HERE });
    expect(r.ok).toBe(true);
  });

  it("takes an answer without text", () => {
    expect(parseUserTurn({ id: "u-2", from: "user", at: AT, here: HERE, answer: { proposal: "p-1", outcome: "accepted" } }).ok).toBe(true);
  });

  it("refuses a turn with neither text nor answer, a blank text, a bad id, an extra key, or a loose here", () => {
    expect(parseUserTurn({ id: "u-3", from: "user", at: AT, here: HERE }).ok).toBe(false);
    expect(parseUserTurn({ id: "u-3", from: "user", at: AT, text: "   ", here: HERE }).ok).toBe(false);
    expect(parseUserTurn({ id: "U 3", from: "user", at: AT, text: "x", here: HERE }).ok).toBe(false);
    expect(parseUserTurn({ id: "u-3", from: "user", at: AT, text: "x", here: HERE, mood: "calm" }).ok).toBe(false);
    expect(parseUserTurn({ id: "u-3", from: "user", at: AT, text: "x", here: { ...HERE, zoomy: 1 } }).ok).toBe(false);
    expect(parseUserTurn({ id: "u-3", from: "user", at: AT, text: "x".repeat(TURN_BOUNDS.text + 1), here: HERE }).ok).toBe(false);
  });
});

describe("parseAgentTurn: cut one by one, against the live scene", () => {
  it("cuts a phantom place from a chip row and keeps the rest, naming the cut by position", () => {
    const river = scene.rivers[0];
    if (river === undefined) throw new Error("no river");
    const r = parseAgentTurn(agent([{ kind: "text", text: "here" }, { kind: "places", places: [{ type: "river", id: river.key }, { type: "basin", id: "atlantis" }] }]), scene);
    if (!r.ok) throw r.error;
    expect(r.value.turn.pieces[1]).toEqual({ kind: "places", places: [{ type: "river", id: river.key }] });
    expect(r.value.dropped).toEqual([{ at: "pieces[1].places[1]", reason: "no basin atlantis on the map" }]);
  });

  it("drops a media strip whose only node is foreign, and a view op to a phantom place", () => {
    const r = parseAgentTurn(agent([{ kind: "text", text: "look" }, { kind: "media", nodes: ["cand:1999-01-01/c-00"] }], { view: [{ op: "locate", place: { type: "item", id: "nope" } }, { op: "home" }] }), scene);
    if (!r.ok) throw r.error;
    expect(r.value.turn.pieces).toEqual([{ kind: "text", text: "look" }]);
    expect(r.value.turn.view).toEqual([{ op: "home" }]);
    expect(r.value.dropped.map((d) => d.at)).toEqual(["pieces[1].nodes[0]", "pieces[1]", "view[0]"]);
  });

  it("fills a tally's rows from the scene and replaces rows the model wrote", () => {
    const r = parseAgentTurn(agent([{ kind: "tally", metric: "state-by-basin", rows: [{ label: "Songs", cells: [{ key: "kept", n: 9999 }] }] }]), scene);
    if (!r.ok) throw r.error;
    const p = r.value.turn.pieces[0];
    expect(p?.kind === "tally" ? p.rows : null).toEqual(tallyRows(scene, "state-by-basin"));
    expect(JSON.stringify(p)).not.toContain("9999");
    expect(r.value.dropped).toEqual([{ at: "pieces[0].rows", reason: "a tally's rows are the server's count of state-by-basin; replaced" }]);
  });

  it("narrows a tally to its scope, and drops one scoped to a phantom place", () => {
    const river = scene.rivers.find((x) => x.items.length > 0);
    if (river === undefined) throw new Error("no river with items");
    const r = parseAgentTurn(agent([{ kind: "tally", metric: "state-by-basin", scope: { type: "river", id: river.key } }, { kind: "tally", metric: "kept-by-night", scope: { type: "river", id: "x:y" } }]), scene);
    if (!r.ok) throw r.error;
    const p = r.value.turn.pieces[0];
    const n = p?.kind === "tally" ? (p.rows ?? []).flatMap((row) => row.cells).reduce((a, c) => a + c.n, 0) : -1;
    expect(n).toBe(river.items.length);
    expect(r.value.dropped.map((d) => d.at)).toEqual(["pieces[1]"]);
  });

  it("files a spend proposal as a proposal, typed through the port's own door", () => {
    const reel = aReel();
    const r = parseAgentTurn(agent([{ kind: "proposal", proposal: { id: "p-run", verb: "audio", input: { verb: "run", nodes: [reel.id], toCalendar: false, cadence: 2 }, why: "the cut is silent" } }]), scene);
    if (!r.ok) throw r.error;
    const p = r.value.turn.pieces[0];
    if (p?.kind !== "proposal") throw new Error("not a proposal");
    expect(SPENDS(p.proposal)).toBe(true);
    expect(r.value.dropped).toEqual([]);
  });

  it("drops a proposal whose input fails the port door, names a foreign node, or reuses an id", () => {
    const it0 = anItem();
    const r = parseAgentTurn(
      agent([
        { kind: "proposal", proposal: { id: "p-1", verb: "verdicts", input: { changes: [{ node: it0.id, verdict: "keep", reasons: [] }] }, why: "strong" } },
        { kind: "proposal", proposal: { id: "p-1", verb: "verdicts", input: { changes: [{ node: it0.id, verdict: "reject", reasons: [] }] }, why: "again" } },
        { kind: "proposal", proposal: { id: "p-2", verb: "verdicts", input: { changes: [{ node: "seed:phantom/sd-999", verdict: "keep", reasons: [] }] }, why: "x" } },
        { kind: "proposal", proposal: { id: "p-3", verb: "goal", input: { text: "more", targets: [{ channel: "D1", n: 99 }] }, why: "x" } },
        { kind: "proposal", proposal: { id: "p-4", verb: "pause", input: { ref: "not/a-group", paused: true }, why: "x" } },
      ]),
      scene,
    );
    if (!r.ok) throw r.error;
    expect(r.value.turn.pieces).toHaveLength(1);
    expect(r.value.dropped.map((d) => d.at)).toEqual(["pieces[1]", "pieces[2]", "pieces[3]", "pieces[4]"]);
    expect(r.value.dropped[0]?.reason).toContain("used twice");
    expect(r.value.dropped[1]?.reason).toContain("no item seed:phantom/sd-999");
  });

  it("resolves a pause by its river's group and a note by its anchor", () => {
    const river = scene.rivers.find((x) => x.group !== null);
    if (river?.group == null) throw new Error("no grouped river");
    const r = parseAgentTurn(
      agent([
        { kind: "proposal", proposal: { id: "p-1", verb: "pause", input: { ref: river.group, paused: true }, why: "x" } },
        { kind: "proposal", proposal: { id: "p-2", verb: "pause", input: { ref: river.key, paused: true }, why: "x" } },
        { kind: "proposal", proposal: { id: "p-3", verb: "note", input: { kind: "node", key: anItem().id, name: "n", text: "more like this", stance: "more" }, why: "x" } },
        { kind: "proposal", proposal: { id: "p-4", verb: "note", input: { kind: "node", key: "ghost", name: "n", text: "t", stance: "" }, why: "x" } },
      ]),
      scene,
    );
    if (!r.ok) throw r.error;
    expect(r.value.turn.pieces.map((p) => (p.kind === "proposal" ? p.proposal.id : p.kind))).toEqual(["p-1", "p-3"]);
  });

  it("holds unnote and swap ids to what the caller knows", () => {
    const prod = scene.rivers.find((x) => x.prod !== null)?.prod;
    const pieces = [{ kind: "proposal", proposal: { id: "p-1", verb: "unnote", input: { id: "n-1" }, why: "x" } }, ...(prod == null ? [] : [{ kind: "proposal", proposal: { id: "p-2", verb: "swapAccept", input: { production: prod.id, core: "nobody" }, why: "x" } }])];
    const blind = parseAgentTurn(agent(pieces), scene);
    const known = parseAgentTurn(agent(pieces), scene, { notes: [], cores: [] });
    if (!blind.ok) throw blind.error;
    expect(blind.value.dropped.filter((d) => !d.reason.includes("another device"))).toEqual([]);
    expect(known.ok).toBe(false);
  });

  it("refuses a turn left with no piece, a broken envelope, and a turn past a bound", () => {
    const bad = parseAgentTurn(agent([{ kind: "media", nodes: ["ghost"] }, { kind: "chart", data: [] }]), scene);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.message).toContain("every piece was cut");
    expect(parseAgentTurn({ ...agent([{ kind: "text", text: "x" }]), from: "user" }, scene).ok).toBe(false);
    expect(parseAgentTurn({ ...agent([{ kind: "text", text: "x" }]), seq: 3 }, scene).ok).toBe(false);
    expect(parseAgentTurn(agent(Array.from({ length: TURN_BOUNDS.pieces + 1 }, () => ({ kind: "text", text: "x" }))), scene).ok).toBe(false);
  });
});
