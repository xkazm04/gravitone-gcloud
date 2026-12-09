// THE OWNER'S PEN ON WORDS AND WAYS (tiger C4) over temp stores with the session stubbed: a line edit is held (it was not: an
// agent rewrite from an older read replaced the owner's words), a way edit is held the same way, the agent hears keptForOwner,
// a hand-back gives the field back, the acts are the owner's alone, and the as-if check writes nothing. Nothing opens foundry-out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-pen-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_PRODUCE_SIDE"] = "real";
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});
const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const AGENT = { kind: "cli-token", uid: "token:t-1", tokenId: "t-1", name: "game-agent", scope: "act" };
const who = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err } from "@gt/domain/errors";
import type { Choice, Game, Screen } from "@gt/domain/game";

import { editLineAction } from "../../app/(studio)/games/[slug]/_actions/acts.ts";
import { revertRevisionAction, revisionsAction } from "../../app/(studio)/games/[slug]/_actions/revisions.ts";
import { handBackPenAction, keepWayAction, wayAsIfAction } from "../../app/(studio)/games/[slug]/_actions/ways.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { editLine } from "../../lib/games/acts.ts";
import { ownedOf, readGame } from "../../lib/games/store.ts";
import { closeKernel } from "../../lib/kernelStore.ts";

const AT = "2026-12-09T10:00:00.000Z";
const SEALED = { flag: "letter_opened", op: "eq", value: false } as const;
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: ["ada"], lines: [{ id: "l1", roleId: "ada", text: "Cold.", takes: [] }, { id: "l2", roleId: "narrator", text: "It was.", takes: [] }], choices, ...extra });

function seed(extra: Partial<Game> = {}): void {
  const g: Game = {
    slug: "ferry",
    title: "Ferry",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
    start: "s-1",
    flags: [{ name: "letter_opened", type: "bool", initial: false }],
    roles: [{ id: "ada", name: "Ada", card: "A pilot." }],
    locations: [{ id: "dock", name: "Dock", card: "Wet." }],
    screens: [screen("s-1", [go("steam", "s-2", { sets: [{ flag: "letter_opened", op: "set", value: true }] }), go("on", "s-3")]), screen("s-2", [go("back", "s-1")]), screen("s-3", [], { ending: { kind: "good", name: "Dawn" } })],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

const file = (): string => readFileSync(path.join(ROOT, "games", "ferry", "game.json"), "utf8");
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);
const owned = async (): Promise<readonly string[]> => [...(await ownedOf(await readGame("ferry")))].sort();
const of = async (id: string): Promise<Screen | undefined> => (await readGame("ferry")).screens.find((s) => s.id === id);

const WRITER: Agent = { name: "writer", scope: "act", who: { who: "writer", kind: "agent" }, actor: { kind: "agent", id: "writer" } };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
type ToolOut = { isError?: boolean; content?: unknown; structuredContent: Record<string, unknown> };
async function agentWrite(screens: readonly unknown[]): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { op: "write", slug: "ferry", screens } } }, { agent: WRITER, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: ToolOut }).result;
}
/** The agent's s-1 as it read it before the owner touched anything, with words of its own. */
const staleS1 = (): unknown => {
  const { lines: _l, ...s } = screen("s-1", [go("steam", "s-2", { label: "Steam the seal", sets: [{ flag: "letter_opened", op: "set", value: true }] }), go("on", "s-3")]);
  return { ...s, title: "Rewritten", lines: [{ id: "l1", roleId: "ada", text: "Colder now." }, { id: "l2", roleId: "narrator", text: "It was." }] };
};

beforeEach(() => {
  who.current = OWNER;
  rmSync(path.join(ROOT, "games"), { recursive: true, force: true });
  seed();
});
afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("a line the owner edited is held", () => {
  it("marks the words and direction it edits, and an agent rewrite from an older read keeps them and is told so", async () => {
    expect((await editLine("ferry", "s-1", "l2", { text: "It was, and worse.", direction: "low" })).ok).toBe(true);
    expect(await owned()).toEqual(["line/s-1/l2/direction", "line/s-1/l2/text"]);
    const r = await agentWrite([staleS1()]);
    expect(r.isError, JSON.stringify(r.content)).not.toBe(true);
    expect([...(r.structuredContent["keptForOwner"] as string[])].sort()).toEqual(["line/s-1/l2/direction", "line/s-1/l2/text"]);
    const s = await of("s-1");
    expect(s?.title).toBe("Rewritten");
    expect(s?.lines.map((l) => [l.id, l.text, l.direction])).toEqual([
      ["l1", "Colder now.", undefined],
      ["l2", "It was, and worse.", "low"],
    ]);
  });

  it("refuses the room's line edit to an agent's token: it would make a mark of the owner's", async () => {
    const before = file();
    who.current = AGENT;
    expect(wire(await editLineAction({ slug: "ferry", screenId: "s-1", lineId: "l2", text: "Mine now." }))).toMatch(/^refused: .*owner/);
    expect(file()).toBe(before);
    expect(await owned()).toEqual([]);
    who.current = OWNER;
    expect(wire(await editLineAction({ slug: "ferry", screenId: "s-1", lineId: "l2", text: "Mine now." }))).toBe("accepted");
    expect(await owned()).toEqual(["line/s-1/l2/text"]);
  });

  it("marks only the field edited, and hands back: then the agent's next write moves it", async () => {
    await editLine("ferry", "s-1", "l2", { text: "It was, and worse." });
    expect(await owned()).toEqual(["line/s-1/l2/text"]);
    expect(wire(await handBackPenAction({ slug: "ferry", keys: ["line/s-1/l2/text"] }))).toBe("accepted");
    expect(await owned()).toEqual([]);
    const r = await agentWrite([staleS1()]);
    expect(r.structuredContent["keptForOwner"]).toBeUndefined();
    expect((await of("s-1"))?.lines[1]?.text).toBe("It was.");
  });
});

describe("a way the owner edited is held", () => {
  it("keeps a condition, an added way and a conditioned line through the agent's stale rewrite", async () => {
    const keep = async (edit: Parameters<typeof keepWayAction>[0]["edit"]) => keepWayAction({ slug: "ferry", edit });
    expect(wire(await keep({ act: "set", screenId: "s-1", wayId: "steam", patch: { when: SEALED } }))).toBe("accepted");
    const added = await keep({ act: "add", screenId: "s-1", way: { id: "leave", label: "Put it back", to: "s-3", when: { flag: "letter_opened", op: "eq", value: true } } });
    expect(added.ok && added.value.made).toBe("leave");
    expect(wire(await keep({ act: "lineWhen", screenId: "s-1", lineId: "l1", when: SEALED }))).toBe("accepted");
    const r = await agentWrite([staleS1()]);
    expect(r.isError, JSON.stringify(r.content)).not.toBe(true);
    expect([...(r.structuredContent["keptForOwner"] as string[])].sort()).toEqual(["line/s-1/l1/when", "way/s-1/leave/label", "way/s-1/leave/to", "way/s-1/leave/when", "way/s-1/steam/when"]);
    const s = await of("s-1");
    expect(s?.choices.map((c) => [c.id, c.label, c.when])).toEqual([
      ["steam", "Steam the seal", SEALED],
      ["on", "Go on", undefined],
      ["leave", "Put it back", { flag: "letter_opened", op: "eq", value: true }],
    ]);
    expect(s?.lines[0]).toMatchObject({ text: "Colder now.", when: SEALED });
  });

  it("keeps a dropped way out, and refuses a pen key that is no field the owner holds", async () => {
    expect(wire(await keepWayAction({ slug: "ferry", edit: { act: "drop", screenId: "s-1", wayId: "on" } }))).toBe("accepted");
    const r = await agentWrite([staleS1()]);
    expect(r.structuredContent["keptForOwner"]).toEqual(["way/s-1/on/dropped"]);
    expect((await of("s-1"))?.choices.map((c) => c.id)).toEqual(["steam"]);
    expect(wire(await handBackPenAction({ slug: "ferry", keys: ["way/s-1/on/check"] }))).toMatch(/^invalid/);
  });

  it("splits a join: a copy under the next free id, that one way retargeted and held", async () => {
    seed({ screens: [screen("s-1", [go("a", "s-3"), go("b", "s-3")]), screen("s-2", []), screen("s-3", [], { ending: { kind: "good", name: "Dawn" } })] });
    const r = await keepWayAction({ slug: "ferry", edit: { act: "split", screenId: "s-1", wayId: "b" } });
    expect(r.ok && r.value.made).toBe("s-4");
    expect((await of("s-1"))?.choices.map((c) => c.to)).toEqual(["s-3", "s-4"]);
    expect((await of("s-4"))?.ending).toEqual({ kind: "good", name: "Dawn" });
    expect(await owned()).toEqual(["way/s-1/b/to"]);
  });

  it("refuses every write to an agent's token and on the fixture's words, and writes nothing", async () => {
    const before = file();
    who.current = AGENT;
    expect(wire(await keepWayAction({ slug: "ferry", edit: { act: "drop", screenId: "s-1", wayId: "on" } }))).toMatch(/^refused: .*owner/);
    expect(wire(await handBackPenAction({ slug: "ferry", keys: ["way/s-1/on/dropped"] }))).toMatch(/^refused: .*owner/);
    expect(file()).toBe(before);
  });
});

describe("a revert and the owner's pen", () => {
  /** The newest revision's number. */
  const newest = async (): Promise<number> => {
    const r = await revisionsAction({ slug: "ferry" });
    if (!r.ok) throw new Error(r.error.error);
    return r.value[0]?.n ?? 0;
  };

  it("does not bring back a way the owner dropped: the drop mark holds it out, and the revert hears which", async () => {
    expect(wire(await keepWayAction({ slug: "ferry", edit: { act: "drop", screenId: "s-1", wayId: "on" } }))).toBe("accepted");
    const dropped = await newest();
    const r = await revertRevisionAction({ slug: "ferry", n: dropped });
    expect(r.ok, wire(r)).toBe(true);
    expect(r.ok && r.value.back).toEqual(["way/s-1/on/dropped"]);
    expect((await of("s-1"))?.choices.map((c) => c.id)).toEqual(["steam"]);
    expect(await owned()).toEqual(["way/s-1/on/dropped"]);
    // Handed back, the same revert puts the way back.
    expect(wire(await handBackPenAction({ slug: "ferry", keys: ["way/s-1/on/dropped"] }))).toBe("accepted");
    const again = await revertRevisionAction({ slug: "ferry", n: dropped });
    expect(again.ok, wire(again)).toBe(true);
    expect((await of("s-1"))?.choices.map((c) => c.id)).toEqual(["steam", "on"]);
  });

  it("does not overwrite a field the owner marked, and keeps the mark", async () => {
    expect(wire(await keepWayAction({ slug: "ferry", edit: { act: "set", screenId: "s-1", wayId: "steam", patch: { when: SEALED } } }))).toBe("accepted");
    expect((await editLine("ferry", "s-1", "l2", { text: "It was, and worse." })).ok).toBe(true);
    // Reverting the way edit's row would take the condition off; the owner's mark keeps it on.
    const r = await revertRevisionAction({ slug: "ferry", n: (await newest()) - 1 });
    expect(r.ok, wire(r)).toBe(true);
    expect(r.ok && r.value.back).toEqual(["way/s-1/steam/when"]);
    const s = await of("s-1");
    expect(s?.choices[0]?.when).toEqual(SEALED);
    expect(s?.lines[1]?.text).toBe("It was, and worse.");
    expect(await owned()).toEqual(["line/s-1/l2/text", "way/s-1/steam/when"]);
  });
});

describe("the as-if check", () => {
  it("plays the edit on a copy: the stuck screen and the lost ending it would make, and nothing written", async () => {
    const before = file();
    const r = await wayAsIfAction({ slug: "ferry", edit: { act: "set", screenId: "s-1", wayId: "on", patch: { when: { flag: "letter_opened", op: "eq", value: true } } } });
    expect(r.ok, wire(r)).toBe(true);
    if (!r.ok) return;
    expect(r.value.updatedAt).toBe(AT);
    expect(r.value.before).toMatchObject({ endings: 1, stuck: 0, complete: true });
    // Open only after steaming: the ending still reached, s-1 never stranded (back leads home), nothing newly never open.
    expect(r.value.after).toMatchObject({ endings: 1, stuck: 0 });
    const drop = await wayAsIfAction({ slug: "ferry", edit: { act: "drop", screenId: "s-1", wayId: "on" } });
    expect(drop.ok && drop.value.endingsLost).toEqual(["s-3"]);
    expect(drop.ok && drop.value.unreached).toEqual(["s-3"]);
    expect(file()).toBe(before);
    const bad = await wayAsIfAction({ slug: "ferry", edit: { act: "set", screenId: "s-1", wayId: "zz", patch: { label: "x" } } });
    expect(wire(bad)).toMatch(/^not-found/);
  });
});
