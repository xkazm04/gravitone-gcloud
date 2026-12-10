// AN AGENT AUTHORS A GAME THROUGH THE DOOR ALONE (spark sphinx-gravitone-crossfire WP6; app/_server/mcp/tools/games.ts,
// gamesItems.ts). The three frictions of the Night Clerk run: the pick (the agent nominates, the owner picks: no op picks),
// a template at create (its mechanics on before any pick, the New-game form's setMechanics), and the item shapes published
// in tools/list (derived from the game door, the studio's fields left out, the size held to a budget).

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-author-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { rmSync } from "node:fs";
import path from "node:path";

import { ok } from "@gt/domain/errors";
import { MECHANIC_TEMPLATES } from "@gt/domain/gameMechanics";
import { openKernel } from "@gt/kernel/kernel";

import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { toolsOf } from "../../app/_server/mcp/projection.ts";
import { registryFaults } from "../../app/_server/mcp/registry.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { pickConcept } from "../../lib/games/acts.ts";
import { gameThread } from "../../lib/games/relay.ts";
import { readGame } from "../../lib/games/store.ts";

const AGENT: Agent = { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: { kind: "agent", id: "game-agent" } };

const k = openKernel(path.join(ROOT, "kernel.sqlite"));
if (!k.ok) throw k.error;
const store = k.value.store;
afterAll(() => {
  k.value.close();
  rmSync(ROOT, { recursive: true, force: true });
});

const deps = (): McpDeps => {
  const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
  return { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => ok(store) };
};

type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
let n = 0;
async function games(op: string, args: Record<string, unknown> = {}): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name: "gt_games", arguments: { op, ...args } } }, { agent: AGENT, deps: deps(), mode: "family", version: "0.1.0" });
  const body = (await r.json()) as { result?: ToolOut; error?: unknown };
  expect(body.error).toBeUndefined();
  return body.result as ToolOut;
}

const concept = (id: string, title: string) => ({ id, title, premise: `${title}: a night clerk decides who gets a key.`, look: "ink and neon, 1980s, wet street", roles: [{ name: "Mara", card: "Mara, 30, clerk, green cardigan" }] });
const THREE = [concept("c-a", "Ledger"), concept("c-b", "Bell"), concept("c-c", "Key")];

type Js = { [k: string]: unknown };
const prop = (js: unknown, ...keys: string[]): Js => keys.reduce<Js>((at, key) => (at[key] ?? {}) as Js, js as Js);

describe("a template at create", () => {
  it("switches the template's mechanics on before any concept is picked, as the New-game form does", async () => {
    const dating = MECHANIC_TEMPLATES.find((t) => t.id === "dating");
    const out = await games("create", { slug: "night-desk", title: "The Night Desk", template: "dating" });
    expect(out.isError).toBeUndefined();
    expect(out.structuredContent).toMatchObject({ slug: "night-desk", stage: "concepts", template: "dating" });
    expect([...(out.structuredContent["mechanics"] as string[])].sort()).toEqual(Object.keys(dating?.mechanics ?? {}).sort());
    const g = await readGame("night-desk");
    expect(g.mechanics).toEqual(dating?.mechanics);
    expect(g.concepts).toEqual([]);

    const plain = await games("create", { slug: "night-plain", title: "Plain" });
    expect(plain.structuredContent["template"]).toBeUndefined();
    expect((await readGame("night-plain")).mechanics).toBeUndefined();
    expect((await games("create", { slug: "night-bad", title: "Bad", template: "chess" })).isError).toBe(true);
  });
});

describe("the pick", () => {
  it("is nominated by the agent and made by the owner; the refusal names every write", async () => {
    expect((await games("nominate", { slug: "night-desk", conceptId: "c-b", why: "The bell." })).structuredContent).toMatchObject({ code: "not-found" });
    expect((await games("write_concepts", { slug: "night-desk", concepts: THREE })).isError).toBeUndefined();

    const before = await games("write", { slug: "night-desk", world: { tone: "quiet, wry", limits: ["no violence"] } });
    expect(before.structuredContent).toMatchObject({ code: "refused" });
    expect(String(before.structuredContent["detail"])).toMatch(/every write but write_concepts waits on the pick/);

    const nominated = await games("nominate", { slug: "night-desk", conceptId: "c-b", why: "The bell gives her one sound to listen for." });
    expect(nominated.isError).toBeUndefined();
    expect(nominated.structuredContent).toMatchObject({ slug: "night-desk", nominated: "c-b", picked: false, view: "/games/night-desk" });
    // Nothing on the game moved: the nomination is a turn in the thread the concepts step shows beside its pick buttons.
    expect((await readGame("night-desk")).concepts.some((c) => c.picked === true)).toBe(false);
    const thread = gameThread(store, "night-desk");
    if (!thread.ok) throw thread.error;
    expect(thread.value.turns.at(-1)).toMatchObject({ turnId: nominated.structuredContent["turnId"], text: expect.stringContaining('c-b, "Bell"') });
    expect((await games("nominate", { slug: "night-desk", conceptId: "c-z", why: "x" })).structuredContent).toMatchObject({ code: "not-found" });

    // The owner's button (lib/games/acts.ts pickConcept), and the writes open.
    const picked = await pickConcept("night-desk", "c-b", { by: { kind: "owner", act: "pick concept" } });
    expect(picked.ok).toBe(true);
    expect((await games("write", { slug: "night-desk", world: { tone: "quiet, wry", limits: ["no violence"] } })).isError).toBeUndefined();
    expect((await games("nominate", { slug: "night-desk", conceptId: "c-a", why: "Second thoughts." })).structuredContent).toMatchObject({ code: "refused" });
  });
});

describe("the shapes tools/list publishes", () => {
  const write = toolsOf("operation").find((t) => t.name === "gt_games_write")?.inputSchema;
  const items = (key: string): Js => prop(write, "properties", key, "items");

  it("derives screens, roles, flags, locations and tests from the game door", () => {
    expect(registryFaults()).toEqual([]);
    expect(prop(items("screens"), "properties", "id")).toMatchObject({ type: "string", pattern: expect.any(String) });
    expect(prop(items("screens"), "required")).toEqual(expect.arrayContaining(["id", "title", "locationId", "lines", "choices"]));
    expect(prop(items("screens"), "properties", "choices", "items", "properties", "to")).toMatchObject({ type: "string" });
    expect(prop(items("roles"), "properties", "heart", "properties", "wants")).toMatchObject({ type: "string" });
    expect(prop(items("flags"), "properties", "type")).toMatchObject({ enum: expect.arrayContaining(["bool", "int"]) });
    expect(Object.keys(prop(items("locations"), "properties"))).toEqual(expect.arrayContaining(["id", "name", "card"]));
    expect(prop(items("tests"), "properties", "picks")).toMatchObject({ type: "array" });
    expect(prop(write, "properties", "mechanics", "anyOf")).toEqual(expect.arrayContaining([expect.objectContaining({ properties: expect.objectContaining({ heart: expect.any(Object) }) })]));
    const concepts = toolsOf("operation").find((t) => t.name === "gt_games_write_concepts")?.inputSchema;
    expect(Object.keys(prop(concepts, "properties", "concepts", "items", "properties"))).toEqual(["id", "title", "premise", "look", "roles"]);
  });

  it("leaves the studio's fields and $refs out, and the family tool within its budget", () => {
    expect(Object.keys(prop(items("screens"), "properties"))).not.toContain("image");
    expect(Object.keys(prop(items("screens"), "properties", "lines", "items", "properties"))).not.toContain("takes");
    expect(Object.keys(prop(items("roles"), "properties"))).not.toEqual(expect.arrayContaining(["voiceId"]));
    const family = JSON.stringify(toolsOf("family").find((t) => t.name === "gt_games"));
    expect(family).not.toContain("$ref");
    // 11.7 KB before the shapes, 24.5 KB with them and `nominate` (WP6): a budget, so a new item is weighed before it ships.
    expect(family.length).toBeLessThan(26_000);
  });
});
