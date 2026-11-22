// THE GAMES' RELAY (spark games WP2; lib/games/relay.ts) over a temp kernel: the owner's words are a `games.say`
// filed once under its turn id, the agent's answer a `games.turn` read through the door whole (a bad envelope
// appends nothing), and the inbox long-polls for says no turn has answered. Subject `{kind: "game", id: slug}`,
// lane `image`.

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-relay-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  return dir;
});

import { rmSync } from "node:fs";
import path from "node:path";

import type { Result } from "@gt/domain/errors";
import { GAMES_SAY_EVENT, GAMES_TURN_EVENT } from "@gt/domain/game";
import { queryEvents } from "@gt/kernel/events-query";
import { openKernel } from "@gt/kernel/kernel";

import { appendGameSay, appendGameTurn, gameInbox, gameThread } from "../../lib/games/relay.ts";

const OWNER = { kind: "operator", id: "owner" } as const;
const AGENT = { kind: "agent", id: "game-agent" } as const;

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
const count = (type: string): number => must(queryEvents(store, { type: [type], limit: 1000 })).events.length;

describe("the owner's say", () => {
  it("files a games.say on the game's subject, lane image, keyed by its turn id", () => {
    const say = must(appendGameSay(store, { slug: "lantern", text: "three concepts, risky ones" }, OWNER, new Date("2026-11-22T10:00:00.000Z")));
    expect(say.turnId).toMatch(/^u-[a-z0-9]+-[a-z0-9]{4}$/);
    const ev = must(queryEvents(store, { type: [GAMES_SAY_EVENT], limit: 10 })).events.at(-1);
    expect(ev).toMatchObject({ type: GAMES_SAY_EVENT, lane: "image", subject: { kind: "game", id: "lantern" }, key: `games-say:${say.turnId}`, actor: OWNER });
  });

  it("appends a say once under its turn id; other words under that id are a conflict", () => {
    const before = count(GAMES_SAY_EVENT);
    const a = must(appendGameSay(store, { slug: "lantern", turnId: "u-once-1", text: "the second one", focus: "s-4" }, OWNER, new Date("2026-11-22T10:01:00.000Z")));
    const b = must(appendGameSay(store, { slug: "lantern", turnId: "u-once-1", text: "the second one", focus: "s-4" }, OWNER, new Date("2026-11-22T10:05:00.000Z")));
    expect(b).toEqual(a);
    expect(count(GAMES_SAY_EVENT)).toBe(before + 1);
    expect(appendGameSay(store, { slug: "lantern", turnId: "u-once-1", text: "other words" }, OWNER)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(count(GAMES_SAY_EVENT)).toBe(before + 1);
  });

  it("refuses words and slugs the door refuses", () => {
    expect(appendGameSay(store, { slug: "lantern", text: "   " }, OWNER).ok).toBe(false);
    expect(appendGameSay(store, { slug: "Bad Slug", text: "hi" }, OWNER).ok).toBe(false);
    expect(appendGameSay(store, { slug: "lantern", text: "hi", focus: "screen-4" }, OWNER).ok).toBe(false);
  });
});

describe("the inbox and the agent's turn", () => {
  it("answers the unanswered says of a game, and none after a turn replies to the newest", async () => {
    const say = must(appendGameSay(store, { slug: "harbour", text: "write the outline" }, OWNER));
    const inbox = must(await gameInbox(store, { slug: "harbour", waitS: 0 }));
    expect(inbox.says.map((s) => s.turnId)).toEqual([say.turnId]);
    expect(inbox.next).toMatch(/^\d+$/);

    const before = count(GAMES_TURN_EVENT);
    const turn = must(appendGameTurn(store, { slug: "harbour", replyTo: say.turnId, text: "outline written: 6 endings", screens: ["s-1", "s-2"] }, AGENT));
    expect(turn.turnId).toMatch(/^a-[a-z0-9]+-[a-z0-9]{4}$/);
    expect(count(GAMES_TURN_EVENT)).toBe(before + 1);
    const ev = must(queryEvents(store, { type: [GAMES_TURN_EVENT], limit: 1000 })).events.at(-1);
    expect(ev).toMatchObject({ lane: "image", subject: { kind: "game", id: "harbour" }, key: `games-turn:${turn.turnId}`, actor: AGENT, data: { screens: ["s-1", "s-2"] } });
    expect(must(await gameInbox(store, { slug: "harbour", waitS: 0 })).says).toEqual([]);
    // Other games' says still wait.
    expect(must(await gameInbox(store, { waitS: 0 })).says.map((s) => s.slug)).toContain("lantern");
  });

  it("long-polls: a say filed during the wait comes back, newer than after", async () => {
    const first = must(await gameInbox(store, { slug: "harbour", waitS: 0 }));
    setTimeout(() => appendGameSay(store, { slug: "harbour", text: "more branches at s-2" }, OWNER), 150);
    const got = must(await gameInbox(store, { slug: "harbour", after: first.next, waitS: 5 }));
    expect(got.says.map((s) => s.text)).toEqual(["more branches at s-2"]);
    expect(Number(got.next)).toBeGreaterThan(Number(first.next));
    expect((await gameInbox(store, { after: "not-a-seq" })).ok).toBe(false);
  });

  it("refuses a bad envelope whole and appends nothing; check appends nothing", () => {
    const say = must(appendGameSay(store, { slug: "quarry", text: "go" }, OWNER));
    const before = count(GAMES_TURN_EVENT);
    expect(appendGameTurn(store, { slug: "quarry", replyTo: say.turnId, text: "" }, AGENT).ok).toBe(false);
    expect(appendGameTurn(store, { slug: "quarry", replyTo: say.turnId, text: "ok", extra: 1 }, AGENT).ok).toBe(false);
    expect(appendGameTurn(store, { slug: "quarry", text: "ok", screens: ["four"] }, AGENT).ok).toBe(false);
    expect(appendGameTurn(store, { slug: "Quarry", text: "ok" }, AGENT).ok).toBe(false);
    expect(appendGameTurn(store, "ok", AGENT).ok).toBe(false);
    expect(appendGameTurn(store, { slug: "quarry", replyTo: "u-nothing-1", text: "ok" }, AGENT)).toMatchObject({ ok: false, error: { code: "not-found" } });
    expect(must(appendGameTurn(store, { slug: "quarry", replyTo: say.turnId, text: "ok" }, AGENT, true)).text).toBe("ok");
    expect(count(GAMES_TURN_EVENT)).toBe(before);
  });

  it("appends a retried turn once; other content under its id is a conflict", () => {
    const say = must(appendGameSay(store, { slug: "quarry", text: "again" }, OWNER));
    const before = count(GAMES_TURN_EVENT);
    const raw = { slug: "quarry", turnId: "a-retry-1", replyTo: say.turnId, text: "done" };
    const a = must(appendGameTurn(store, raw, AGENT));
    const b = must(appendGameTurn(store, raw, AGENT));
    expect(b).toEqual(a);
    expect(count(GAMES_TURN_EVENT)).toBe(before + 1);
    expect(appendGameTurn(store, { ...raw, text: "something else" }, AGENT)).toMatchObject({ ok: false, error: { code: "conflict" } });
    const thread = must(gameThread(store, "quarry"));
    expect(thread.turns.map((t) => t.turnId)).toContain("a-retry-1");
    expect(thread.says.length).toBe(2);
  });
});
