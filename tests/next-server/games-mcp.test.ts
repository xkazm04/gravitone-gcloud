// DECISION-STORY GAMES ON THE AGENT DOOR (spark games WP2; app/_server/mcp/tools/games.ts, gamesWrite.ts) through
// the JSON-RPC layer over a temp kernel and a temp games folder (GAMES_STORE_DIR). A round trip: create -> three
// concepts -> the owner's pick (written straight to the store: no op can make it) -> a graph with one dead end,
// answered with the validator's dead-end finding. The owner's acts are no op in either projection; an ask answers
// lib/games/jobs.ts's result verbatim and confirmAsk is never reached; drawn pictures and recorded takes are kept
// off the agent's writes.

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-mcp-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

// The asks' seam (WP3 fills lib/games/jobs.ts): the op must hand back whatever it answers, and never confirm.
const jobs = vi.hoisted(() => ({ askArt: vi.fn(), askLines: vi.fn(), confirmAsk: vi.fn() }));
vi.mock("../../lib/games/jobs.ts", () => jobs);

import { rmSync } from "node:fs";
import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { openKernel } from "@gt/kernel/kernel";

import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { toolsOf } from "../../app/_server/mcp/projection.ts";
import { DESCRIPTION_MAX, opsOf, registryFaults } from "../../app/_server/mcp/registry.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { appendGameSay } from "../../lib/games/relay.ts";
import { readGame, writeGame } from "../../lib/games/store.ts";

const AGENT: Agent = { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: { kind: "agent", id: "game-agent" } };

const k = openKernel(path.join(ROOT, "kernel.sqlite"));
if (!k.ok) throw k.error;
const store = k.value.store;
afterAll(() => {
  k.value.close();
  rmSync(ROOT, { recursive: true, force: true });
});

function must<T>(r: Result<T>): T {
  if (!r.ok) throw r.error;
  return r.value;
}

const deps = (): McpDeps => {
  const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
  return { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => ok(store) };
};

type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
let n = 0;
async function call(name: string, args: Record<string, unknown>, agent: Agent = AGENT, mode: "family" | "operation" = "family"): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }, { agent, deps: deps(), mode, version: "0.1.0" });
  const body = (await r.json()) as { result?: ToolOut; error?: unknown };
  expect(body.error).toBeUndefined();
  return body.result as ToolOut;
}
const games = (op: string, args: Record<string, unknown> = {}, agent?: Agent) => call("gt_games", { op, ...args }, agent);

const concept = (id: string, title: string) => ({ id, title, premise: `${title}: a lighthouse keeper decides who to let ashore.`, look: "gouache, teal and rust, 1950s, long lens", roles: [{ name: "Ines", card: "Ines, 40, keeper, wool coat, grey braid" }] });
const screen = (id: string, title: string, choices: { id: string; label: string; to: string }[], ending?: { kind: string; name: string }) => ({
  id,
  title,
  happens: `${title} on the gallery at night.`,
  locationId: "lamp",
  roleIds: ["ines"],
  lines: [{ id: `${id}-l1`, roleId: "ines", text: "Who rows out at this hour?" }],
  choices,
  ...(ending === undefined ? {} : { ending }),
});
const SHA = "a".repeat(64);

describe("the games family", () => {
  it("publishes one gt_games tool within the description limit, and holds the registry's rules", () => {
    expect(registryFaults()).toEqual([]);
    const t = toolsOf("family").find((x) => x.name === "gt_games");
    expect(t?.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(opsOf("games").map((s) => s.op)).toEqual(["inbox", "turn", "list", "read", "create", "nominate", "write_concepts", "write", "remove_screens", "propose_branches", "ask_art", "ask_lines", "look_propose", "voice_search", "cast_propose", "cast_read", "check", "propose_promise", "stage", "joins", "note", "runs"]);
    for (const op of ["inbox", "list", "read", "check", "joins", "runs"]) expect(opsOf("games").find((s) => s.op === op)?.annotations.readOnlyHint, op).toBe(true);
    expect(opsOf("games").find((s) => s.op === "remove_screens")?.annotations.destructiveHint).toBe(true);
  });

  it("has no op that picks, keeps or confirms, in either projection", () => {
    const OWNERS = /pick|keep|confirm|launch|spend/i;
    expect(opsOf("games").filter((s) => OWNERS.test(s.op)).map((s) => s.op)).toEqual([]);
    expect(toolsOf("operation").filter((t) => t.name.startsWith("gt_games_") && OWNERS.test(t.name)).map((t) => t.name)).toEqual([]);
  });
});

describe("a round trip", () => {
  it("create -> three concepts -> the owner's pick -> a graph whose dead end comes back as a finding", async () => {
    const created = await games("create", { slug: "lighthouse", title: "The Lighthouse" });
    expect(created.isError).toBeUndefined();
    expect(created.structuredContent).toMatchObject({ slug: "lighthouse", stage: "concepts", view: "/games/lighthouse" });
    expect((await games("create", { slug: "lighthouse", title: "Again" })).structuredContent).toMatchObject({ code: "conflict" });

    expect((await games("write_concepts", { slug: "lighthouse", concepts: [concept("c-a", "Tide")] })).isError).toBe(true);
    const picky = await games("write_concepts", { slug: "lighthouse", concepts: [{ ...concept("c-a", "Tide"), picked: true }, concept("c-b", "Fog"), concept("c-c", "Salt")] });
    expect(picky.structuredContent).toMatchObject({ code: "refused" });
    const written = await games("write_concepts", { slug: "lighthouse", concepts: [concept("c-a", "Tide"), concept("c-b", "Fog"), concept("c-c", "Salt")] });
    expect(written.structuredContent).toMatchObject({ stage: "concepts", concepts: ["c-a", "c-b", "c-c"] });

    // Screens wait on the pick.
    expect((await games("write", { slug: "lighthouse", screens: [screen("s-1", "Lamp", [])] })).structuredContent).toMatchObject({ code: "refused" });

    // The owner's pick, simulated in the store (S1: the owner says which; S2: a button).
    const g = await readGame("lighthouse");
    await writeGame({ ...g, concepts: g.concepts.map((c) => (c.id === "c-b" ? { ...c, picked: true } : c)) } satisfies Game);
    expect((await games("write_concepts", { slug: "lighthouse", concepts: [concept("c-a", "Tide"), concept("c-b", "Fog"), concept("c-c", "Salt")] })).structuredContent).toMatchObject({ code: "refused" });

    const out = await games("write", {
      slug: "lighthouse",
      start: "s-1",
      flags: [{ name: "trust", type: "bool", initial: false }],
      roles: [{ id: "ines", name: "Ines", card: "Ines, 40, keeper, wool coat, grey braid" }],
      locations: [{ id: "lamp", name: "The lamp room", card: "brass lamp, salt-fogged glass" }],
      screens: [
        screen("s-1", "A boat at the rocks", [{ id: "c1", label: "Light the way", to: "s-2" }, { id: "c2", label: "Douse the lamp", to: "s-3" }]),
        screen("s-2", "They land", [], { kind: "good", name: "Safe harbour" }),
        screen("s-3", "Dark water", []),
      ],
    });
    expect(out.isError).toBeUndefined();
    expect(out.structuredContent).toMatchObject({ slug: "lighthouse", stage: "art", written: ["s-1", "s-2", "s-3"] });
    const findings = out.structuredContent["findings"] as { kind: string; screenId?: string }[];
    expect(findings).toContainEqual(expect.objectContaining({ kind: "dead-end", screenId: "s-3" }));

    const read = await games("read", { slug: "lighthouse" });
    expect(read.structuredContent).toMatchObject({ stage: "art", start: "s-1", screenCount: 3 });
    expect((read.structuredContent["outline"] as unknown[])[0]).toEqual({ id: "s-1", title: "A boat at the rocks", act: 1, locationId: "lamp", to: ["s-2", "s-3"], lines: 1, picture: "none" });
    const full = (await games("read", { slug: "lighthouse", screens: ["s-3", "s-99"] })).structuredContent;
    expect((full["screens"] as { id: string }[]).map((s) => s.id)).toEqual(["s-3"]);
    expect(full).toMatchObject({ missing: ["s-99"], pictures: {}, recorded: [] });
    expect(full["outline"]).toBeUndefined();

    expect(read.structuredContent["look"]).toBeUndefined();
    // The look (WP-L1) is read whole: proposals, the owner's tuned HUDs and the picks.
    const lookHud = { id: "hud-a", name: "Lamp", origin: "agent", idea: "Lamp light.", fonts: { display: "cinzel", text: "zilla" }, scale: { subtitle: 3, speaker: 2, choice: 3 }, colors: { subtitle: "#ffffff", speaker: "#ffffff", panel: "#000000aa", choice: "#ffffff", choiceText: "#000000", accent: "#ffaa00" }, panel: { shape: "bar", position: "bottom", width: 1 }, choices: { shape: "pill", layout: "row" } } as const;
    const look = { hud: [lookHud, { ...lookHud, id: "hud-a-tuned", name: "Lamp · tuned", origin: "owner" as const, parent: "hud-a" }], pickedHud: "hud-a-tuned" };
    await writeGame({ ...(await readGame("lighthouse")), look } satisfies Game);
    expect((await games("read", { slug: "lighthouse" })).structuredContent["look"]).toEqual(look);

    const fix = await games("write", { slug: "lighthouse", screens: [screen("s-3", "Dark water", [], { kind: "bad", name: "Wreck" })] });
    expect((fix.structuredContent["findings"] as { kind: string }[]).filter((f) => f.kind === "dead-end")).toEqual([]);

    const branch = await games("propose_branches", { slug: "lighthouse", from: "s-2", options: [[screen("s-4", "A", [])], [screen("s-5", "B", [])], [screen("s-6", "C", [])]] });
    expect(branch.structuredContent).toMatchObject({ from: "s-2", options: [{ screens: ["s-4"] }, { screens: ["s-5"] }, { screens: ["s-6"] }] });
    expect(branch.structuredContent["proposalId"]).toMatch(/^bp-/);
    expect((await readGame("lighthouse")).proposals?.[0]?.kept).toBeUndefined();
    expect((await games("propose_branches", { slug: "lighthouse", from: "s-2", options: [[screen("s-4", "A", [])], [screen("s-5", "B", [])]] })).isError).toBe(true);

    const say = must(appendGameSay(store, { slug: "lighthouse", text: "write the outline" }, { kind: "operator", id: "owner" }));
    expect((await games("inbox", { slug: "lighthouse", waitS: 0 })).structuredContent["says"]).toEqual([expect.objectContaining({ turnId: say.turnId })]);
    expect((await games("turn", { slug: "lighthouse", replyTo: say.turnId, text: "three screens, one ending", screens: ["s-1", "s-2", "s-3"] })).structuredContent).toMatchObject({ appended: true });
    expect((await games("inbox", { slug: "lighthouse", waitS: 0 })).structuredContent["says"]).toEqual([]);
    expect((await games("turn", { slug: "no-such-game", text: "hi" })).structuredContent).toMatchObject({ code: "not-found" });
  });

  it("keeps drawn pictures and recorded takes off the agent's writes", async () => {
    const g = await readGame("lighthouse");
    const take = { id: "t1", blobSha: SHA, voiceId: "v-1", chars: 25, at: "2026-11-22T10:00:00.000Z" };
    const variant = { id: "v1", blobSha: SHA, prompt: "the lamp room", refs: ["plate:lamp"], at: "2026-11-22T10:00:00.000Z" };
    await writeGame({ ...g, screens: g.screens.map((s) => (s.id === "s-2" ? { ...s, image: { variants: [variant], picked: "v1" }, lines: s.lines.map((l) => ({ ...l, takes: [take] })) } : s)) });

    // A full screen is written back as it was read, and nothing of it moves.
    const was = (await readGame("lighthouse")).screens;
    const full = (await games("read", { slug: "lighthouse", screens: ["s-1", "s-2"] })).structuredContent;
    expect(full).toMatchObject({ pictures: { "s-2": `/api/blob/${SHA}?w=1280` }, recorded: ["s-2/s-2-l1"] });
    expect((await games("write", { slug: "lighthouse", screens: full["screens"] })).isError).toBeUndefined();
    expect((await readGame("lighthouse")).screens).toEqual(was);

    const withImage = { ...screen("s-2", "They land", [], { kind: "good", name: "Safe harbour" }), image: { variants: [] } };
    expect((await games("write", { slug: "lighthouse", screens: [withImage] })).structuredContent).toMatchObject({ code: "refused" });
    const reworded = screen("s-2", "They land", [], { kind: "good", name: "Safe harbour" });
    expect((await games("write", { slug: "lighthouse", screens: [{ ...reworded, lines: [{ id: "s-2-l1", roleId: "ines", text: "New words" }] }] })).structuredContent).toMatchObject({ code: "refused" });
    expect((await games("write", { slug: "lighthouse", screens: [{ ...reworded, lines: [] }] })).structuredContent).toMatchObject({ code: "refused" });

    const retitled = await games("write", { slug: "lighthouse", screens: [{ ...reworded, title: "They land at dawn" }] });
    expect(retitled.isError).toBeUndefined();
    const s2 = (await readGame("lighthouse")).screens.find((s) => s.id === "s-2");
    expect(s2).toMatchObject({ title: "They land at dawn", image: { picked: "v1" }, lines: [{ takes: [take] }] });

    expect((await games("remove_screens", { slug: "lighthouse", ids: ["s-2"] })).structuredContent).toMatchObject({ code: "refused" });
    expect((await games("remove_screens", { slug: "lighthouse", ids: ["s-1"] })).structuredContent).toMatchObject({ code: "refused" });
    expect((await games("write", { slug: "lighthouse", roles: [{ id: "ines", name: "Ines", card: "x", voiceId: "v-9" }] })).structuredContent).toMatchObject({ code: "refused" });
  });

  it("refuses every write to a read token", async () => {
    const read = { ...AGENT, scope: "read" } as Agent;
    expect((await games("list", {}, read)).isError).toBeUndefined();
    expect((await games("create", { slug: "other", title: "Other" }, read)).structuredContent).toMatchObject({ code: "refused", reason: "token-scope" });
  });
});

describe("the asks", () => {
  it("answers the jobs' result verbatim and never confirms", async () => {
    jobs.askArt.mockReturnValueOnce(err("unavailable", "game-art: WP3 has not landed."));
    const refused = await games("ask_art", { slug: "lighthouse", scope: { kind: "screens" } });
    expect(refused.structuredContent).toMatchObject({ code: "unavailable", detail: expect.stringContaining("game-art: WP3 has not landed.") });

    const receipt = { receiptId: "rc-1", producer: "game-lines", units: 412, usd: 0.03, what: "3 lines, 412 characters in cast voices" };
    jobs.askLines.mockReturnValueOnce(ok(receipt));
    const priced = await games("ask_lines", { slug: "lighthouse", scope: { kind: "line", screenId: "s-2", lineId: "s-2-l1" } });
    expect(priced.structuredContent).toEqual({ ask: receipt, view: "/games/lighthouse" });
    expect(jobs.askLines).toHaveBeenLastCalledWith("lighthouse", { kind: "line", screenId: "s-2", lineId: "s-2-l1" }, { store, actor: { kind: "agent", id: expect.any(String) } });

    expect((await games("ask_art", { slug: "lighthouse", scope: { kind: "everything" } })).isError).toBe(true);
    expect(jobs.confirmAsk).not.toHaveBeenCalled();
  });
});
