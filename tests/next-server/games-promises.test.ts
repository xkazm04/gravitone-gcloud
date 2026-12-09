// WHAT THE STORY PROMISES, SERVED (tiger L1): `gt_games propose_promise` over a temp games folder with the session stubbed - a
// draft its walk breaks is written unkept, a mis-aimed draft and one the walk misses are refused in the door's words; only the
// owner keeps (an agent's token is refused); `check` proves each promise with a walk that plays, a KEPT one broken is a
// finding, a draft's is not; every agent write then answers the kept promises; the owner keeps a candidate on one press and
// drops it. Nothing opens foundry-out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-promises-"));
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

import { dropPromiseAction, keepPromiseAction } from "../../app/(studio)/games/[slug]/_actions/promises.ts";
import { checkGameAction } from "../../app/(studio)/games/[slug]/_actions/staging.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";

const AT = "2026-12-09T10:00:00.000Z";
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: [], lines: [], choices, ...extra });
const opened = { flag: "opened", op: "eq", value: true } as const;

function seed(extra: Partial<Game> = {}): void {
  const g: Game = {
    slug: "letter",
    title: "Letter",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Ada", card: "a" }], picked: true }],
    start: "s-1",
    flags: [{ name: "opened", type: "bool", initial: false }],
    roles: [],
    locations: [{ id: "dock", name: "Dock", card: "Wet." }],
    screens: [
      // The desk: steam the letter, and it comes back still open with steam still offered.
      screen("s-1", [go("steam", "s-2", { sets: [{ flag: "opened", op: "set", value: true }] }), go("sealed", "s-3")]),
      screen("s-2", [], { next: [{ id: "back", to: "s-1" }] }),
      screen("s-3", [go("read", "s-4", { when: opened }), go("give", "s-5")]),
      screen("s-4", [], { ending: { kind: "good", name: "Read" } }),
      screen("s-5", [], { ending: { kind: "bad", name: "Given" } }),
    ],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

const WRITER: Agent = { name: "writer", scope: "act", who: { who: "writer", kind: "agent" }, actor: { kind: "agent", id: "writer" } };
const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
const deps: McpDeps = { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => err("unavailable", "no kernel in this test") };
type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown>; content?: { text: string }[] };
async function call(args: Record<string, unknown>): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "gt_games", arguments: { slug: "letter", ...args } } }, { agent: WRITER, deps, mode: "family", version: "0.1.0" });
  return ((await r.json()) as { result: ToolOut }).result;
}
const said = (o: ToolOut): string => o.content?.map((c) => c.text).join(" ") ?? "";
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);
const held = (): Game => JSON.parse(readFileSync(path.join(ROOT, "games", "letter", "game.json"), "utf8")) as Game;
const STEAM = { says: "Steam stays shut once the letter is open", holds: { kind: "never", screen: "s-1", choice: "steam", when: opened }, from: { picks: ["steam"] } };

beforeEach(() => {
  who.current = OWNER;
  rmSync(path.join(ROOT, "games"), { recursive: true, force: true });
  seed();
});
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("promises, served", () => {
  it("a draft its walk breaks is written unkept; mis-aimed or missed by its walk, refused in the door's words", async () => {
    const r = await call({ op: "propose_promise", ...STEAM });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ id: "p-s-1-never", kept: false });
    expect(held().promises).toEqual([{ id: "p-s-1-never", ...STEAM }]);
    const aim = await call({ op: "propose_promise", ...STEAM, holds: { ...STEAM.holds, when: { flag: "opened", op: "eq", value: false } } });
    expect(aim.isError).toBe(true);
    expect(said(aim)).toMatch(/does not break it on letter as written: the walk to s-1 keeps it/);
    expect((await call({ op: "propose_promise", ...STEAM, from: { picks: [] } })).isError).toBe(true);
    expect(said(await call({ op: "propose_promise", ...STEAM, holds: { kind: "never", screen: "s-1", choice: "stem" } }))).toMatch(/s-1 has no choice stem/);
    expect(said(await call({ op: "propose_promise", ...STEAM, holds: { kind: "never", screen: "s-1", choice: "steam", when: opened, kept: true } }))).toMatch(/invalid|Unrecognized/i);
    expect(held().promises?.length).toBe(1);
  });
  it("check proves each: a draft broken informs, a kept one broken is a finding; writes then answer the kept promises", async () => {
    await call({ op: "propose_promise", ...STEAM });
    const draft = await call({ op: "check" });
    expect(draft.structuredContent["promises"]).toEqual([{ id: "p-s-1-never", says: STEAM.says, state: "broken", met: 1, picks: ["steam"], at: "s-1" }]);
    expect((draft.structuredContent["findings"] as { kind: string }[]).some((f) => f.kind === "promise-broken")).toBe(false);
    who.current = AGENT;
    expect(wire(await keepPromiseAction({ slug: "letter", id: "p-s-1-never" }))).toMatch(/^refused: .*owner/);
    who.current = OWNER;
    expect(wire(await keepPromiseAction({ slug: "letter", id: "p-s-1-never" }))).toBe("accepted");
    const kept = await call({ op: "check" });
    expect(kept.structuredContent["findings"]).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "promise-broken", at: "p-s-1-never", screenId: "s-1" })]));
    const room = await checkGameAction({ slug: "letter" });
    expect(room.ok && room.value.promises).toEqual([expect.objectContaining({ id: "p-s-1-never", state: "broken" })]);
    const w = await call({ op: "write", screens: [screen("s-1", [go("steam", "s-2", { sets: [{ flag: "opened", op: "set", value: true }], when: { flag: "opened", op: "eq", value: false } }), go("sealed", "s-3")])] });
    expect(w.isError).toBeFalsy();
    expect(w.structuredContent["promises"]).toEqual([{ id: "p-s-1-never", says: STEAM.says }]);
    const fixed = await call({ op: "check" });
    expect(fixed.structuredContent["promises"]).toEqual([expect.objectContaining({ kept: true, state: "holds" })]);
    expect((fixed.structuredContent["findings"] as { kind: string }[]).some((f) => f.kind === "promise-broken")).toBe(false);
  });
  it("the owner keeps a candidate on one press, through the same door, and drops it", async () => {
    expect(wire(await keepPromiseAction({ slug: "letter", draft: { ...STEAM, id: "p-s-1-steam" } }))).toBe("accepted");
    expect(held().promises).toEqual([{ id: "p-s-1-steam", ...STEAM, kept: true }]);
    expect(wire(await keepPromiseAction({ slug: "letter", draft: { ...STEAM, from: { picks: ["sealed"] } } }))).toMatch(/^conflict: letter holds this promise already/);
    expect(wire(await dropPromiseAction({ slug: "letter", id: "p-s-1-steam" }))).toBe("accepted");
    expect("promises" in held()).toBe(false);
    expect(wire(await dropPromiseAction({ slug: "letter", id: "p-s-1-steam" }))).toBe("not-found: letter holds no promise p-s-1-steam");
  });
});
