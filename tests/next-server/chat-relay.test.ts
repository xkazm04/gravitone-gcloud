// THE SHARED CHAT RELAY (lib/chat/relay.ts, lib/chat/inbox.ts, app/(studio)/_chat/turns.ts; WP-C 2026-11-22). The
// canvas's relay lifted for a second surface: per surface, a person's say and an agent's turn file once under their
// ids and fold back in order; a press on a proposal is filed as the person's turn (accept-as-turn) and waits on
// nothing; two surfaces never read each other's threads, events or inbox; and the canvas files exactly the ledger
// shapes it filed before the lift.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  process.env["GRAVITONE_STORE_PATH"] = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gt-chat-relay-")), "kernel.sqlite");
});

import type { Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { queryEvents } from "@gt/kernel/events-query";
import { openKernel } from "@gt/kernel/kernel";
import type { Store } from "@gt/kernel/store";

import { answerOf, merge, waitingOf } from "../../app/(studio)/_chat/turns.ts";
import { CHAT_SURFACES, type AnyTurn } from "../../app/(studio)/_chat/wire.ts";
import { readInbox } from "../../lib/chat/inbox.ts";
import { appendDraft, appendSay, appendTurn, currentThread, latestDraft, latestThread, mintThreadId, newThread, readThread, saidIn } from "../../lib/chat/relay.ts";

const OP: Actor = { kind: "operator", id: "operator" };
const AG: Actor = { kind: "agent", id: "agent" };
const CANVAS = CHAT_SURFACES.canvas;
const REELS = CHAT_SURFACES["reels-new"];

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

let store: Store;
beforeEach(() => {
  store = must(openKernel(":memory:")).store;
});

const user = (id: string, text?: string, answer?: AnyTurn["answer"]) => ({ id, from: "user" as const, at: "2026-11-22T10:00:00.000Z", here: { draft: { title: "", hook: "", path: "", slug: "" } }, ...(text === undefined ? {} : { text }), ...(answer === undefined ? {} : { answer }) });
/** A canvas person-turn: the canvas's `here`. */
const onMap = (id: string, text: string) => ({ ...user(id, text), here: { level: 0, cam: { x: 0, y: 0, z: 1 }, sel: null, sheet: false, lens: null } });
const agent = (id: string, replyTo?: string) => ({ id, from: "agent" as const, at: "2026-11-22T10:00:30.000Z", ...(replyTo === undefined ? {} : { replyTo }), pieces: [{ kind: "text", text: "noted" }] });

describe("the relay, per surface", () => {
  it("files a say and a turn once each and folds them back in order", () => {
    const thread = must(currentThread(store, REELS, OP));
    expect(thread).toMatch(/^rn-[a-z0-9]{4}-\d{8}$/);
    const said = must(appendSay(store, REELS, { thread, turn: user("u1", "a race of ships") }, OP));
    expect(said.appended).toBe(true);
    expect(must(appendSay(store, REELS, { thread, turn: user("u1", "a race of ships") }, OP)).appended).toBe(false);
    must(appendTurn(store, REELS, { thread, turn: agent("a1", "u1") }, AG));
    const t = must(readThread<AnyTurn>(store, REELS, thread));
    expect(t.turns.map((x) => x.id)).toEqual(["u1", "a1"]);
    expect(must(saidIn(store, REELS, thread, "u1"))).toBe(true);
    expect(must(saidIn(store, REELS, thread, "a1"))).toBe(false);
  });

  it("refuses a different turn under a used id, never overwriting it", () => {
    const thread = must(currentThread(store, REELS, OP));
    must(appendSay(store, REELS, { thread, turn: user("u1", "first") }, OP));
    const again = appendSay(store, REELS, { thread, turn: user("u1", "second") }, OP);
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error.code).toBe("conflict");
  });

  it("files a press on a proposal as the person's turn, which waits on nothing", () => {
    const thread = must(currentThread(store, REELS, OP));
    must(appendSay(store, REELS, { thread, turn: user("u1", "draft it") }, OP));
    must(appendTurn(store, REELS, { thread, turn: agent("a1", "u1") }, AG));
    must(appendSay(store, REELS, { thread, turn: user("u2", undefined, { proposal: "p1", outcome: "accepted" }) }, OP));
    const turns = must(readThread<AnyTurn>(store, REELS, thread)).turns;
    expect(answerOf(turns, "p1")).toEqual({ proposal: "p1", outcome: "accepted" });
    expect(waitingOf(turns)).toBeNull();
    expect(waitingOf([...turns, { id: "u3", from: "user", at: "x", text: "and now?" }])).toBe("u3");
    expect(merge(turns, [{ ...turns[0], text: "edited" } as AnyTurn]).map((x) => x.text)[0]).toBe("edited");
  });

  it("begins a new thread and reads only its turns", () => {
    const first = must(currentThread(store, REELS, OP));
    must(appendSay(store, REELS, { thread: first, turn: user("u1", "old") }, OP));
    const second = must(newThread(store, REELS, OP, new Date("2026-11-22T12:00:00Z")));
    expect(must(latestThread(store, REELS))).toBe(second);
    expect(must(readThread(store, REELS, second)).turns).toEqual([]);
    expect(mintThreadId(REELS, new Date("2026-11-22T00:00:00Z"), () => new Uint8Array([0, 1, 2, 3]))).toBe("rn-0123-20261122");
  });
});

describe("two surfaces are isolated", () => {
  it("never read each other's threads, events or inbox", async () => {
    const cv = must(currentThread(store, CANVAS, OP));
    const rn = must(currentThread(store, REELS, OP));
    expect(cv.startsWith("cv-")).toBe(true);
    expect(rn.startsWith("rn-")).toBe(true);
    must(appendSay(store, CANVAS, { thread: cv, turn: onMap("same-id", "on the map") }, OP));
    must(appendSay(store, REELS, { thread: rn, turn: user("same-id", "on the reel") }, OP));
    expect(must(readThread<AnyTurn>(store, CANVAS, cv)).turns.map((t) => t.text)).toEqual(["on the map"]);
    expect(must(readThread<AnyTurn>(store, REELS, rn)).turns.map((t) => t.text)).toEqual(["on the reel"]);
    // A surface's thread id read under the other surface names nothing.
    expect(must(readThread(store, CANVAS, rn)).turns).toEqual([]);
    const inbox = must(await readInbox(store, REELS, {}));
    expect((inbox["messages"] as { turn: AnyTurn }[]).map((m) => m.turn.text)).toEqual(["on the reel"]);
    expect(inbox["thread"]).toBe(rn);
  });

  it("files the canvas's events exactly as before the lift", () => {
    const cv = must(currentThread(store, CANVAS, OP));
    must(appendSay(store, CANVAS, { thread: cv, turn: onMap("u1", "hi") }, OP));
    const rows = must(queryEvents(store, { type: ["canvas.say", "canvas.thread"], by: "seq", order: "asc", limit: 10 })).events;
    expect(rows.map((e) => [e.type, e.lane, e.subject?.kind])).toEqual([
      ["canvas.thread", "scout", "canvas-thread"],
      ["canvas.say", "scout", "canvas-thread"],
    ]);
    const reel = must(currentThread(store, REELS, OP));
    must(appendSay(store, REELS, { thread: reel, turn: user("u1", "hi") }, OP));
    const reelRows = must(queryEvents(store, { type: ["reel-chat.say"], limit: 10 })).events;
    expect(reelRows.map((e) => [e.type, e.lane, e.subject?.kind])).toEqual([["reel-chat.say", "reel", "reel-chat-thread"]]);
  });
});

describe("what waits for the agent", () => {
  const JOB: Actor = { kind: "machine", id: "reel-moodboard" };

  it("a job's turn answers nobody: the person's line before it still waits, and only the agent's turn answers it", async () => {
    const rn = must(currentThread(store, REELS, OP));
    must(appendSay(store, REELS, { thread: rn, turn: user("u1", "show me a look") }, OP));
    must(appendTurn(store, REELS, { thread: rn, turn: agent("mb-1") }, JOB));
    const waiting = must(await readInbox(store, REELS, {}));
    expect((waiting["messages"] as { turn: AnyTurn }[]).map((m) => m.turn.id)).toEqual(["u1"]);
    must(appendTurn(store, REELS, { thread: rn, turn: agent("a1", "u1") }, AG));
    expect(must(await readInbox(store, REELS, {}))["messages"]).toEqual([]);
  });

  it("keeps the card's hand edits on their own, newest first, and refuses a surface with no card", () => {
    const rn = must(currentThread(store, REELS, OP));
    expect(must(latestDraft(store, REELS, rn))).toBeNull();
    must(appendDraft(store, REELS, { thread: rn, id: "d1", at: "2026-11-22T10:01:00.000Z", draft: { title: "A" } }, OP));
    must(appendDraft(store, REELS, { thread: rn, id: "d2", at: "2026-11-22T10:02:00.000Z", draft: { title: "AB" } }, OP));
    expect(must(latestDraft(store, REELS, rn))).toEqual({ id: "d2", at: "2026-11-22T10:02:00.000Z", draft: { title: "AB" } });
    // A draft is no say: nothing waits for the agent because of it.
    expect(must(readThread<AnyTurn>(store, REELS, rn)).turns).toEqual([]);
    const cv = must(currentThread(store, CANVAS, OP));
    const r = appendDraft(store, CANVAS, { thread: cv, id: "d1", at: "2026-11-22T10:01:00.000Z", draft: {} }, OP);
    expect(!r.ok && r.error.message).toBe("canvas keeps no draft card");
  });
});
