// THE SCOUT CANVAS ON THE AGENT DOOR (app/_server/mcp/tools/{canvas,canvasView}.ts; spark canvas-agent WP-1). Every
// op is called through the JSON-RPC layer (answerRpc) over an in-memory kernel and the FIXTURE side, as an act-scope
// agent, in BOTH projections: the person's say reaches canvas_inbox with its `here`, canvas_turn files an answer on
// the current thread with every id resolved on the live map, and nothing an agent proposes runs.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Nothing here may open the operator's store: the kernel is in memory, and any other read lands in a temp file.
vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  process.env["GRAVITONE_STORE_PATH"] = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gt-mcp-canvas-")), "kernel.sqlite");
  process.env["GRAVITONE_PRODUCE_SIDE"] = "fixture";
});

import { ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { queryEvents } from "@gt/kernel/events-query";
import { openKernel } from "@gt/kernel/kernel";
import type { Store } from "@gt/kernel/store";

import { parseUserTurn } from "../../app/(studio)/scout/canvas/_agent/door.ts";
import { CANVAS_EVENTS, PROPOSAL_VERBS, type AgentTurn } from "../../app/(studio)/scout/canvas/_agent/kinds.ts";
import { tallyRows } from "../../app/(studio)/scout/canvas/_agent/tally.ts";
import { buildScene } from "../../app/(studio)/scout/canvas/_canvas/scene/index.ts";
import { appendCanvasSay, currentThread, newThread, readThread } from "../../app/(studio)/scout/canvas/_live/thread.ts";
import { fixtureCanvas } from "../../app/(studio)/scout/canvas/_port/fixture.ts";
import type { ServerCanvas } from "../../app/(studio)/scout/canvas/_port/port.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { toolsOf } from "../../app/_server/mcp/projection.ts";
import { registryFaults } from "../../app/_server/mcp/registry.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";

const OPERATOR: Actor = { kind: "operator", id: "operator" };
const AGENT: Agent = { name: "canvas-agent", scope: "act", who: { who: "canvas-agent", kind: "agent" }, actor: { kind: "agent", id: "canvas-agent" } };
const AT = "2026-11-21T10:00:00.000Z";
const HERE = { level: 2, cam: { x: 10, y: 20, z: 2.2 }, sel: null, sheet: false, lens: "waits" };

function must<T>(r: Result<T>): T {
  if (!r.ok) throw r.error;
  return r.value;
}

let store: Store;
let side: ServerCanvas;
const writes = { audio: vi.fn(), verdicts: vi.fn(), note: vi.fn(), swapAccept: vi.fn(), productionVerdict: vi.fn(), commit: vi.fn() };
beforeEach(() => {
  store = must(openKernel(":memory:")).store;
  for (const f of Object.values(writes)) f.mockReset();
  // The fixture's reads, and every write it could do replaced by a spy: an agent turn must reach none of them.
  side = { ...fixtureCanvas, ...writes } as unknown as ServerCanvas;
});

const deps = (): McpDeps => {
  const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
  return { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => ok(store), canvas: async () => side };
};

type Mode = "family" | "operation";
type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
let n = 0;
async function tool(mode: Mode, family: "canvas", op: string, args: Record<string, unknown>): Promise<ToolOut> {
  const params = mode === "family" ? { name: `gt_${family}`, arguments: { op, ...args } } : { name: `gt_${family}_${op}`, arguments: args };
  const r = await answerRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params }, { agent: AGENT, deps: deps(), mode, version: "0.1.0" });
  const body = (await r.json()) as { result?: ToolOut; error?: unknown };
  expect(body.error).toBeUndefined();
  return body.result as ToolOut;
}

const say = (id: string, text: string) => {
  const thread = must(currentThread(store, OPERATOR));
  return must(appendCanvasSay(store, { thread, turn: must(parseUserTurn({ id, from: "user", at: AT, text, here: HERE })) }, OPERATOR));
};

const turnsFiled = () => must(queryEvents(store, { type: [CANVAS_EVENTS.turn], limit: 100 })).events;

async function scene() {
  const v = must(await fixtureCanvas.view());
  const ps = await fixtureCanvas.productions();
  return buildScene(v, ps.ok ? ps.value.productions : []);
}

describe.each<Mode>(["family", "operation"])("the round trip (%s projection)", (mode) => {
  it("a say reaches the inbox with its here; the answer files on the thread; readThread folds both", async () => {
    const s = say("u-1", "what waits on me?");
    const inbox = await tool(mode, "canvas", "inbox", {});
    expect(inbox.isError).toBeUndefined();
    const messages = inbox.structuredContent["messages"] as { thread: string; seq: number; turn: { id: string; here: unknown } }[];
    expect(messages.map((m) => m.turn.id)).toEqual(["u-1"]);
    expect(messages[0]?.turn.here).toEqual(HERE);
    expect(messages[0]?.thread).toBe(s.thread);
    expect(inbox.structuredContent["thread"]).toBe(s.thread);
    expect(inbox.structuredContent["next"]).toBe(s.seq);

    const river = (await scene()).rivers[0];
    const turn = await tool(mode, "canvas", "turn", { turn: { id: "a-1", replyTo: "u-1", pieces: [{ kind: "text", text: "Three weirs." }, { kind: "places", places: [{ type: "river", id: river?.key }] }], view: [{ op: "locate", place: { type: "river", id: river?.key } }] } });
    expect(turn.isError).toBeUndefined();
    expect(turn.structuredContent).toMatchObject({ filed: true, thread: s.thread, turnId: "a-1", dropped: [], appended: true });

    const t = must(readThread(store, s.thread));
    expect(t.turns.map((x) => `${x.from}:${x.id}`)).toEqual(["user:u-1", "agent:a-1"]);
    const after = must(readThread(store, s.thread, s.seq));
    expect(after.turns.map((x) => x.id)).toEqual(["a-1"]);
    expect((await tool(mode, "canvas", "inbox", {})).structuredContent["messages"]).toEqual([]);
  });

  it("files nothing twice on a retry under the same id", async () => {
    say("u-1", "hello");
    const body = { id: "a-1", pieces: [{ kind: "text", text: "hi" }] };
    const first = await tool(mode, "canvas", "turn", { turn: body });
    const again = await tool(mode, "canvas", "turn", { turn: body });
    expect(first.structuredContent["appended"]).toBe(true);
    expect(again.structuredContent).toMatchObject({ filed: true, appended: false, seq: first.structuredContent["seq"] });
  });
});

describe("canvas_inbox: the long-poll", () => {
  it("returns a say filed during the wait, well before waitS runs out", async () => {
    const first = say("u-1", "hello");
    setTimeout(() => say("u-2", "and the reels?"), 300);
    const out = await tool("family", "canvas", "inbox", { after: first.seq, waitS: 10 });
    expect((out.structuredContent["messages"] as { turn: { id: string } }[]).map((m) => m.turn.id)).toEqual(["u-2"]);
    expect(out.structuredContent["waitedMs"] as number).toBeGreaterThanOrEqual(250);
    expect(out.structuredContent["waitedMs"] as number).toBeLessThan(3000);
  });

  it("answers at once with waitS 0 and writes nothing, even before any thread", async () => {
    const out = await tool("family", "canvas", "inbox", { waitS: 0 });
    expect(out.structuredContent["messages"]).toEqual([]);
    expect(out.structuredContent["thread"]).toBeUndefined();
    expect(must(queryEvents(store, { limit: 10 })).events).toEqual([]);
  });
});

describe("canvas_turn: the door on the live map", () => {
  it("drops a phantom place and a foreign node, and files neither", async () => {
    say("u-1", "show me");
    const out = await tool("family", "canvas", "turn", { turn: { id: "a-1", pieces: [{ kind: "text", text: "Here." }, { kind: "places", places: [{ type: "basin", id: "atlantis" }] }, { kind: "media", nodes: ["cand:1999-01-01/c-00"] }] } });
    expect(out.isError).toBeUndefined();
    expect((out.structuredContent["dropped"] as { at: string }[]).map((d) => d.at)).toEqual(["pieces[1].places[0]", "pieces[1]", "pieces[2].nodes[0]", "pieces[2]"]);
    const stored = JSON.stringify(turnsFiled()[0]?.data);
    expect(stored).not.toContain("atlantis");
    expect(stored).not.toContain("1999-01-01");
  });

  it("replaces a tally's model-written rows with the server's count", async () => {
    say("u-1", "how many?");
    const out = await tool("family", "canvas", "turn", { turn: { id: "a-1", pieces: [{ kind: "tally", metric: "blockers-by-kind", rows: [{ label: "x", cells: [{ key: "verdict", n: 4242 }] }] }] } });
    expect(out.structuredContent["dropped"]).toEqual([{ at: "pieces[0].rows", reason: "a tally's rows are the server's count of blockers-by-kind; replaced" }]);
    const turn = (turnsFiled()[0]?.data as { turn: AgentTurn }).turn;
    const p = turn.pieces[0];
    expect(p?.kind === "tally" ? p.rows : null).toEqual(tallyRows(await scene(), "blockers-by-kind"));
    expect(JSON.stringify(turn)).not.toContain("4242");
  });

  it("files a spend proposal as a proposal and launches nothing", async () => {
    say("u-1", "make it sound");
    const reel = (await scene()).reels[0];
    const before = must(await fixtureCanvas.view()).audio;
    const out = await tool("family", "canvas", "turn", { turn: { id: "a-1", pieces: [{ kind: "proposal", proposal: { id: "p-run", verb: "audio", input: { verb: "run", nodes: [reel?.id], toCalendar: true, cadence: 2 }, why: "the cut is silent" } }] } });
    expect(out.structuredContent).toMatchObject({ filed: true, proposals: 1, dropped: [] });
    for (const f of Object.values(writes)) expect(f).not.toHaveBeenCalled();
    expect(must(await fixtureCanvas.view()).audio).toEqual(before);
    expect(must(queryEvents(store, { limit: 50 })).events.every((e) => e.type.startsWith("canvas."))).toBe(true);
  });

  it("refuses a turn of only bad pieces, and files nothing", async () => {
    say("u-1", "x");
    const out = await tool("family", "canvas", "turn", { turn: { id: "a-1", pieces: [{ kind: "places", places: [{ type: "river", id: "ghost" }] }, { kind: "proposal", proposal: { id: "p", verb: "launch", input: {}, why: "x" } }] } });
    expect(out.isError).toBe(true);
    expect(String(out.structuredContent["detail"] ?? out.structuredContent["error"])).toContain("every piece was cut");
    expect(turnsFiled()).toEqual([]);
  });

  it("refuses a replyTo that names no message of the current thread", async () => {
    say("u-1", "x");
    const out = await tool("family", "canvas", "turn", { turn: { id: "a-1", replyTo: "u-9", pieces: [{ kind: "text", text: "hi" }] } });
    expect(out.isError).toBe(true);
    expect(turnsFiled()).toEqual([]);
  });
});

describe("the thread in the ledger", () => {
  it("refuses a say under a used id with other words", () => {
    say("u-1", "first words");
    expect(say("u-1", "first words").appended).toBe(false);
    const thread = must(currentThread(store, OPERATOR));
    const r = appendCanvasSay(store, { thread, turn: must(parseUserTurn({ id: "u-1", from: "user", at: AT, text: "other words", here: HERE })) }, OPERATOR);
    expect(r.ok ? null : r.error.code).toBe("conflict");
  });

  it("a new thread becomes the current one, minted cv-<4>-<yyyymmdd>", () => {
    const first = must(currentThread(store, OPERATOR));
    const next = must(newThread(store, OPERATOR, new Date(AT)));
    expect(next).toMatch(/^cv-[0-9a-z]{4}-20261121$/);
    expect(next).not.toBe(first);
    expect(must(currentThread(store, OPERATOR))).toBe(next);
  });
});

describe("canvas_view and canvas_guide", () => {
  it("projects the map with place refs, and one place's items paged", async () => {
    const all = await tool("family", "canvas", "view", {});
    expect(all.structuredContent["items"]).toBeUndefined();
    const rivers = all.structuredContent["rivers"] as { place: { type: string; id: string }; items: number }[];
    const big = rivers.find((r) => r.items > 2);
    if (big === undefined) throw new Error("no river with items");
    const page = await tool("operation", "canvas", "view", { place: big.place, limit: 2 });
    const items = page.structuredContent["items"] as { total: number; rows: { place: { type: string } }[]; cursor?: number };
    expect(items.total).toBe(big.items);
    expect(items.rows.map((r) => r.place.type)).toEqual(["item", "item"]);
    expect(items.cursor).toBe(2);
    expect((await tool("family", "canvas", "view", { place: { type: "river", id: "ghost" } })).isError).toBe(true);
  });

  it("guides with a JSON Schema for every proposal verb", async () => {
    const g = await tool("family", "canvas", "guide", {});
    expect(Object.keys(g.structuredContent["proposals"] as object)).toEqual([...PROPOSAL_VERBS]);
    expect(g.structuredContent["viewOps"]).toContain("locate");
  });

  it("keeps the registry clean and the family schemas building", () => {
    expect(registryFaults()).toEqual([]);
    const read = toolsOf("family").find((t) => t.name === "gt_canvas");
    const ops = (read?.inputSchema["oneOf"] as { properties: { op: { const: string } } }[]).map((b) => b.properties.op.const);
    expect(ops).toEqual(expect.arrayContaining(["inbox", "view", "guide", "turn"]));
    expect(toolsOf("operation").map((t) => t.name)).toEqual(expect.arrayContaining(["gt_canvas_view", "gt_canvas_turn"]));
  });
});
