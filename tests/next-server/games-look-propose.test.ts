// THE AGENT PROPOSES LOOKS (spark games S3 WP-L2; app/_server/mcp/tools/gamesLook.ts, @gt/domain/gameLookPropose)
// through the JSON-RPC layer over a temp kernel and a temp games folder. The owner says "three HUD styles"; the agent
// answers with `look_propose` replying to that say: the round is appended as the agent's (origin stamped over whatever
// the caller claimed), and the turn naming the three answers the say, so the room's live read reads it answered.
// Exactly three; a face outside the curated set refused with the door's path; a read-only game refused in the store's
// words; past LOOK_MAX the oldest stand-ins make room first, then the agent's earlier rounds, each named, and the
// owner's, the picked and anything drawn never. Nothing opens foundry-out.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-look-propose-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { ArtStyle, HudStyle, ShellStyle } from "@gt/domain/gameLook";
import { shellGuide } from "@gt/domain/gameShell.guide";
import { openKernel } from "@gt/kernel/kernel";

import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { appendGameSay, gameInbox, gameThread } from "../../lib/games/relay.ts";
import { readGame } from "../../lib/games/store.ts";

const AGENT: Agent = { name: "game-agent", scope: "act", who: { who: "game-agent", kind: "agent" }, actor: { kind: "agent", id: "game-agent" } };
const OWNER = { kind: "operator", id: "owner" } as const;
const AT = "2026-11-23T10:00:00.000Z";

const k = openKernel(path.join(ROOT, "kernel.sqlite"));
if (!k.ok) throw k.error;
const store = k.value.store;
beforeAll(() => mkdirSync(path.join(ROOT, "games"), { recursive: true }));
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
const propose = (args: Record<string, unknown>): Promise<ToolOut> => games("look_propose", args);
async function games(op: string, args: Record<string, unknown>): Promise<ToolOut> {
  const r = await answerRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name: "gt_games", arguments: { op, ...args } } }, { agent: AGENT, deps: deps(), mode: "family", version: "0.1.0" });
  const body = (await r.json()) as { result?: ToolOut; error?: unknown };
  expect(body.error).toBeUndefined();
  return body.result as ToolOut;
}

function game(slug: string, extra: Partial<Game> = {}): Game {
  return {
    slug,
    title: "The Lantern Quarter",
    concepts: [{ id: "c-1", title: "Lanterns", premise: "A night market.", look: "Ink and watercolour noir.", roles: [{ name: "Pip", card: "Pip" }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [],
    locations: [{ id: "dock", name: "Dock", card: "A wet dock" }],
    screens: [{ id: "s-1", title: "Dock", happens: "Rain.", locationId: "dock", roleIds: [], lines: [], choices: [], ending: { kind: "good", name: "Dawn" } }],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
}

function seed(g: Game): void {
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

/** An agent's HUD as the skill sends it: no id, no origin, no round. */
const hud = (name: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  name,
  idea: `${name}: words over the rain.`,
  fonts: { display: "cinzel", text: "baskerville" },
  scale: { subtitle: 3.4, speaker: 2.4, choice: 3 },
  colors: { subtitle: "#f6efe0", speaker: "#ffb347", panel: "#0b0d0cd9", choice: "#1a1410e6", choiceText: "#f6efe0", accent: "#5f9e88" },
  panel: { shape: "box", position: "bottom", width: 0.8 },
  choices: { shape: "plate", layout: "stack" },
  ...over,
});
const art = (name: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({ name, look: `${name}: gouache, soot and amber, 1890s, long lens, thick line, paper grain.`, ...over });

const shell = (name: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({ name, idea: `${name}: the menus.`, css: `.item{opacity:.9}/* ${name} */`, ...over });

const STAND_IN: HudStyle = { ...(hud("Stand-in") as Omit<HudStyle, "id" | "origin">), id: "hud-stand", origin: "stand-in" };

describe("look_propose", () => {
  it("appends three agent HUDs as round 1 and answers the owner's say with a turn naming them", async () => {
    seed(game("lantern"));
    const say = must(appendGameSay(store, { slug: "lantern", text: "three HUD styles", focus: "s-1" }, OWNER));
    const out = await propose({ slug: "lantern", kind: "hud", items: [hud("Brass Ledger"), hud("Wet Placard"), hud("Lamp Glass")], replying: say.turnId });
    expect(out.isError).toBeUndefined();
    expect(out.structuredContent).toMatchObject({ slug: "lantern", kind: "hud", round: 1, ids: ["hud-r1-1", "hud-r1-2", "hud-r1-3"], dropped: [], view: "/games/lantern" });
    const g = await readGame("lantern");
    const mine = (g.look?.hud ?? []).filter((h) => h.round === 1);
    expect(mine.map((h) => [h.id, h.name, h.origin, h.round])).toEqual([
      ["hud-r1-1", "Brass Ledger", "agent", 1],
      ["hud-r1-2", "Wet Placard", "agent", 1],
      ["hud-r1-3", "Lamp Glass", "agent", 1],
    ]);
    // Paired with the say: the turn answers it, names the three, and the inbox no longer holds the say.
    const thread = must(gameThread(store, "lantern"));
    expect(thread.turns.at(-1)).toMatchObject({ replyTo: say.turnId, turnId: out.structuredContent["turnId"], text: "Three HUD styles, round 1: Brass Ledger · Wet Placard · Lamp Glass." });
    expect(must(await gameInbox(store, { slug: "lantern" })).says).toEqual([]);

    // Re-asking replaces nothing: round 2 is appended beside round 1.
    const again = await propose({ slug: "lantern", kind: "hud", items: [hud("Copper Wire"), hud("Chapel Slate"), hud("Gaslight")] });
    expect(again.structuredContent).toMatchObject({ round: 2, ids: ["hud-r2-1", "hud-r2-2", "hud-r2-3"] });
    expect(again.structuredContent["turnId"]).toBeUndefined();
    expect(((await readGame("lantern")).look?.hud ?? []).filter((h) => h.origin === "agent")).toHaveLength(6);
  });

  it("refuses a replying say the game never heard, and writes nothing", async () => {
    seed(game("unheard"));
    const out = await propose({ slug: "unheard", kind: "art", items: [art("A"), art("B"), art("C")], replying: "u-zzzz-0000" });
    expect(out.structuredContent).toMatchObject({ code: "not-found" });
    expect((await readGame("unheard")).look).toBeUndefined();
  });

  it("takes exactly three", async () => {
    seed(game("three"));
    expect((await propose({ slug: "three", kind: "hud", items: [hud("A"), hud("B")] })).structuredContent).toMatchObject({ code: "invalid" });
    expect((await propose({ slug: "three", kind: "art", items: [art("A"), art("B"), art("C"), art("D")] })).structuredContent).toMatchObject({ code: "invalid" });
    expect((await readGame("three")).look).toBeUndefined();
  });

  it("refuses a face outside the curated set with the door's path", async () => {
    seed(game("faces"));
    const out = await propose({ slug: "faces", kind: "hud", items: [hud("A"), hud("B", { fonts: { display: "comic-sans", text: "zilla" } }), hud("C")] });
    expect(out.structuredContent).toMatchObject({ code: "invalid" });
    expect(String(out.structuredContent["detail"])).toMatch(/^HUD style 2: fonts\.display: /);
    expect((await readGame("faces")).look).toBeUndefined();
  });

  it("stamps the origin agent and its own round over what the caller claims, and refuses media and parents", async () => {
    seed(game("claims"));
    const out = await propose({ slug: "claims", kind: "art", items: [art("A", { origin: "owner", round: 9 }), art("B", { origin: "stand-in" }), art("C", { id: "art-mine" })] });
    expect(out.isError).toBeUndefined();
    const held = ((await readGame("claims")).look?.art ?? []).filter((a) => a.round !== undefined);
    expect(held.map((a) => [a.id, a.origin, a.round])).toEqual([
      ["art-r1-1", "agent", 1],
      ["art-r1-2", "agent", 1],
      ["art-mine", "agent", 1],
    ]);
    expect((await propose({ slug: "claims", kind: "art", items: [art("D", { sampleSha: "a".repeat(64) }), art("E"), art("F")] })).structuredContent).toMatchObject({ code: "refused" });
    expect((await propose({ slug: "claims", kind: "hud", items: [hud("D", { parent: "hud-x" }), hud("E"), hud("F")] })).structuredContent).toMatchObject({ code: "refused" });
    expect((await propose({ slug: "claims", kind: "art", items: [art("G", { id: "art-mine" }), art("H"), art("I")] })).structuredContent).toMatchObject({ code: "conflict" });
  });

  it("refuses a read-only game in the store's words", async () => {
    seed(game("foreign", { readOnly: { owner: "dev-7f3a", ownerName: "studio-pc", at: AT } }));
    const out = await propose({ slug: "foreign", kind: "hud", items: [hud("A"), hud("B"), hud("C")] });
    expect(out.structuredContent).toMatchObject({ code: "refused" });
    expect(String(out.structuredContent["detail"])).toContain("read-only");
  });

  it("makes room past LOOK_MAX: oldest stand-ins first, then earlier rounds, never the owner's, the picked or the drawn", async () => {
    // 24 HUDs held: 3 stand-ins (the first picked, the second a tuned HUD's parent), the owner's tuned copy, and
    // 20 agent HUDs in rounds 1..7 (round 7 short), so a round of three must make three places.
    const standIns: HudStyle[] = [0, 1, 2].map((i) => ({ ...STAND_IN, id: `hud-stand-${i}`, name: `Stand-in ${i}` }));
    const tuned: HudStyle = { ...STAND_IN, id: "hud-stand-1-tuned", name: "Stand-in 1 · tuned", origin: "owner", parent: "hud-stand-1" };
    const agent: HudStyle[] = Array.from({ length: 20 }, (_, i) => ({ ...STAND_IN, id: `hud-a-${i}`, name: `Agent ${i}`, origin: "agent", round: Math.floor(i / 3) + 1 }));
    seed(game("full", { look: { hud: [...standIns, tuned, ...agent], pickedHud: "hud-stand-0" } }));
    const first = await propose({ slug: "full", kind: "hud", items: [hud("X"), hud("Y"), hud("Z")] });
    expect(first.isError).toBeUndefined();
    // Only one stand-in is free (one picked, one a parent): it goes, then the two oldest of round 1.
    expect(first.structuredContent).toMatchObject({ round: 8, dropped: [{ id: "hud-stand-2", origin: "stand-in" }, { id: "hud-a-0", origin: "agent", round: 1 }, { id: "hud-a-1", origin: "agent", round: 1 }] });
    const g = await readGame("full");
    expect(g.look?.hud).toHaveLength(24);
    expect(g.look?.hud?.map((h) => h.id)).toEqual(expect.arrayContaining(["hud-stand-0", "hud-stand-1", "hud-stand-1-tuned", "hud-r8-1", "hud-r8-2", "hud-r8-3"]));
    expect(g.look?.pickedHud).toBe("hud-stand-0");

    // Art: 12 held, every one the owner's pick or drawn - no room, the round refused and nothing written.
    const drawn: ArtStyle[] = Array.from({ length: 12 }, (_, i) => ({ id: `art-d-${i}`, name: `Drawn ${i}`, origin: "agent", look: "Ink.", sampleScreenId: "s-1", sampleSha: "b".repeat(64), round: 1 }));
    seed(game("drawn", { look: { art: drawn } }));
    const none = await propose({ slug: "drawn", kind: "art", items: [art("A"), art("B"), art("C")] });
    expect(none.structuredContent).toMatchObject({ code: "refused" });
    expect(String(none.structuredContent["detail"])).toContain("only 0 can make room");
    expect((await readGame("drawn")).look?.art).toHaveLength(12);
  });

  it("starts from the look the room showed: on a game with no look, its stand-ins are written down beside the round", async () => {
    seed(game("lantern-quarter"));
    const out = await propose({ slug: "lantern-quarter", kind: "hud", items: [hud("A"), hud("B"), hud("C")] });
    expect(out.isError).toBeUndefined();
    const l = (await readGame("lantern-quarter")).look;
    expect(l?.hud?.map((h) => h.origin)).toEqual(["stand-in", "stand-in", "stand-in", "agent", "agent", "agent"]);
    expect(l?.art?.[0]?.id).toBe("art-own");
  });
});

describe("three shells", () => {
  it("land as one round, answer the say, and read back without their stylesheets but by id", async () => {
    seed(game("menus"));
    const say = must(appendGameSay(store, { slug: "menus", text: "three shells" }, OWNER));
    const out = await propose({ slug: "menus", kind: "shell", items: [shell("Doors", { origin: "owner", round: 7 }), shell("Album"), shell("Held")], replying: say.turnId });
    expect(out.isError).toBeUndefined();
    expect(out.structuredContent).toMatchObject({ kind: "shell", round: 1, ids: ["shell-r1-1", "shell-r1-2", "shell-r1-3"], dropped: [], findings: [] });
    const g = await readGame("menus");
    expect(g.look?.shell?.map((s) => [s.name, s.origin, s.round, s.css])).toEqual(["Doors", "Album", "Held"].map((n) => [n, "agent", 1, `.item{opacity:.9}/* ${n} */`]));
    expect(g.look?.pickedShell).toBeUndefined();
    expect(must(gameThread(store, "menus")).turns.at(-1)).toMatchObject({ replyTo: say.turnId, text: "Three shells, round 1: Doors · Album · Held." });
    expect(must(await gameInbox(store, { slug: "menus" })).says).toEqual([]);

    const read = await games("read", { slug: "menus" });
    expect(read.structuredContent["look"]).toMatchObject({ shell: [{ id: "shell-r1-1", name: "Doors" }, { id: "shell-r1-2" }, { id: "shell-r1-3" }] });
    expect(JSON.stringify(read.structuredContent)).not.toContain("opacity");
    expect((await games("read", { slug: "menus", shell: "shell-r1-2" })).structuredContent).toMatchObject({ shell: { name: "Album", css: ".item{opacity:.9}/* Album */" }, picked: false });
    expect((await games("read", { slug: "menus", shell: "shell-none" })).structuredContent).toMatchObject({ code: "not-found" });
  });

  it("are refused by the line of the sheet, and the guide says what may stand there", async () => {
    seed(game("menus-bad"));
    const out = await propose({ slug: "menus-bad", kind: "shell", items: [shell("A"), shell("B", { css: ".item{color:red}\n.door{color:red}" }), shell("C")] });
    expect(out.structuredContent).toMatchObject({ code: "invalid" });
    expect(String(out.structuredContent["detail"])).toMatch(/^shell 2: css: line 2: the class `\.door` is not in the tree/);
    expect((await readGame("menus-bad")).look).toBeUndefined();
    const guide = (await games("read", { slug: "menus-bad", shell: "guide" })).structuredContent;
    expect(guide).toEqual({ slug: "menus-bad", guide: shellGuide() });
  });

  it("an agent cannot pick one: no key of an item or of the act does", async () => {
    seed(game("menus-pick"));
    expect((await propose({ slug: "menus-pick", kind: "shell", items: [shell("A", { picked: true }), shell("B"), shell("C")] })).structuredContent).toMatchObject({ code: "invalid" });
    expect((await propose({ slug: "menus-pick", kind: "shell", items: [shell("A"), shell("B"), shell("C")], pickedShell: "shell-r1-1" })).structuredContent).toMatchObject({ code: "invalid" });
    expect((await readGame("menus-pick")).look).toBeUndefined();
  });

  it("keep each other on a game that holds nothing else, round after round", async () => {
    const held = { id: "shell-old", name: "Old", origin: "agent", idea: "Old.", css: ".item{opacity:1}", round: 1 } satisfies ShellStyle;
    seed(game("menus-bare", { concepts: [], look: { title: { screenId: "s-1" }, shell: [held], pickedShell: held.id } }));
    const out = await propose({ slug: "menus-bare", kind: "shell", items: [shell("A"), shell("B"), shell("C")] });
    expect(out.structuredContent).toMatchObject({ round: 2 });
    expect((await readGame("menus-bare")).look).toMatchObject({ title: { screenId: "s-1" }, pickedShell: "shell-old", shell: [{ id: "shell-old" }, { name: "A" }, { name: "B" }, { name: "C" }] });
  });
});
