// /reels/new's CONVERSATION (WP-C, 2026-11-22): the turn door (app/(studio)/reels/new/_agent/door.ts), the draft card's
// rules (./_agent/draft.ts: a draft proposal is held to parseIdea at accept, and create lands reel.json), the moodboard
// prompts (lib/reel/moodboard.ts), and the two MCP ops (gt_read reel_inbox, gt_launch reel_turn) called through the
// JSON-RPC layer as an act-scope agent in both projections - and nothing an agent proposes runs.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-reel-chat-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["REELS_STORE_DIR"] = path.join(dir, "reels");
  return dir;
});

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { queryEvents } from "@gt/kernel/events-query";
import { openKernel } from "@gt/kernel/kernel";
import type { Store } from "@gt/kernel/store";

import { applyDraft, draftOfThread, ideaRefusal, latestMoodboard, openingDraft, slugShown } from "../../app/(studio)/reels/new/_agent/draft.ts";
import { parseReelAgentTurn, parseReelUserTurn } from "../../app/(studio)/reels/new/_agent/door.ts";
import { fixtureReelThread } from "../../app/(studio)/reels/new/_agent/fixtureThread.ts";
import { EMPTY_DRAFT, REEL_CHAT, type DraftInput } from "../../app/(studio)/reels/new/_agent/kinds.ts";
import { IDEA_LIMITS } from "../../app/(studio)/reels/new/slug.ts";
import type { McpDeps } from "../../app/_server/mcp/op.ts";
import type { Agent } from "../../app/_server/mcp/principal.ts";
import { registryFaults } from "../../app/_server/mcp/registry.ts";
import { answerRpc } from "../../app/_server/mcp/rpc.ts";
import { appendSay, currentThread } from "../../lib/chat/relay.ts";
import { MOODBOARD_DEFAULT, moodboardPrompts, NO_TRANSCRIPT, techniquePrompt } from "../../lib/reel/moodboard.ts";
import { createReel } from "../../lib/reel/studio.ts";

const OP: Actor = { kind: "operator", id: "operator" };
const AGENT: Agent = { name: "reel-agent", scope: "act", who: { who: "reel-agent", kind: "agent" }, actor: { kind: "agent", id: "reel-agent" } };
const AT = "2026-11-22T10:00:00.000Z";
const IDEA: DraftInput = { title: "Who built the world's ships, 1950–2024", hook: "Which country built the most ships?", path: "Britain leads in 1950, Japan takes it in 1956, Korea in 2000 and China from 2010, with dated launches between" };

const YARDS: DraftInput = { ...IDEA, title: "Shipyards by country, 1950–2024" };

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

describe("the turn door", () => {
  it("keeps a draft proposal and cuts an agent's image piece, naming the cut", () => {
    const p = must(
      parseReelAgentTurn({
        id: "a1",
        from: "agent",
        at: AT,
        pieces: [
          { kind: "text", text: "ships" },
          { kind: "image", images: [], job: "x" },
          { kind: "proposal", proposal: { id: "p1", verb: "draft", input: IDEA, why: "three lead changes" } },
          { kind: "proposal", proposal: { id: "p2", verb: "moodboard", input: { technique: "t9" }, why: "look" } },
        ],
      }),
    );
    expect(p.turn.pieces.map((x) => x.kind)).toEqual(["text", "proposal"]);
    expect(p.dropped.map((d) => d.at)).toEqual(["pieces[1]", "pieces[3]"]);
    expect(p.dropped[1]?.reason).toContain("technique");
    expect(p.dropped[0]?.reason).toContain("moodboard job");
  });

  it("refuses a turn left with nothing, and a user turn that says nothing", () => {
    expect(parseReelAgentTurn({ id: "a1", from: "agent", at: AT, pieces: [{ kind: "image", images: [], job: "x" }] }).ok).toBe(false);
    expect(parseReelUserTurn({ id: "u1", from: "user", at: AT, here: { draft: EMPTY_DRAFT } }).ok).toBe(false);
    expect(parseReelUserTurn({ id: "u1", from: "user", at: AT, text: "ships", here: { draft: EMPTY_DRAFT } }).ok).toBe(true);
  });
});

describe("the draft card", () => {
  it("holds an accepted draft to parseIdea and keeps the person's pick", () => {
    const pick = { sha: "a".repeat(64), mime: "image/png", technique: "t2", n: 1 } as const;
    const next = applyDraft({ ...EMPTY_DRAFT, pick }, { ...IDEA, gate: { steps: 74, onScreen: 8, leadChanges: 3, overtakes: 20, events: 6 } });
    expect(next.title).toBe(IDEA.title);
    expect(next.pick).toEqual(pick);
    expect(ideaRefusal(next)).toBeNull();
    expect(ideaRefusal(applyDraft(EMPTY_DRAFT, { ...IDEA, hook: "Britain wins" }))).toBe("hook is a question: a race video asks one and the last frame answers it");
    expect(ideaRefusal(applyDraft(EMPTY_DRAFT, { ...IDEA, path: "short" }))).toContain(`under ${IDEA_LIMITS.path} characters`);
    expect(slugShown(next)).toBe("who-built-the-world-s-ships-1950-2024");
  });

  it("is the card the thread's last person-turn carried, and the newest moodboard is the job's", () => {
    const turns = fixtureReelThread();
    const card = draftOfThread(turns);
    expect(card.title).toBe("Who built the world's cars, 1950–2023");
    expect(card.pick?.n).toBe(2);
    expect(latestMoodboard(turns)?.images).toHaveLength(3);
    expect(draftOfThread([])).toEqual(EMPTY_DRAFT);
  });

  it("opens on the hand-saved card when it is newer than the person's last turn, else on that turn's", () => {
    const turns = fixtureReelThread();
    const lastAt = [...turns].reverse().find((t) => t.from === "user")?.at ?? "";
    const mine = { ...EMPTY_DRAFT, title: "edited by hand", transcript: "top left: the year" };
    expect(openingDraft(turns, { at: "2099-01-01T00:00:00.000Z", draft: mine })).toEqual(mine);
    expect(openingDraft(turns, { at: lastAt, draft: mine })).toEqual(draftOfThread(turns));
    expect(openingDraft([], { at: "2000-01-01T00:00:00.000Z", draft: mine })).toEqual(mine);
    expect(openingDraft([], null)).toEqual(EMPTY_DRAFT);
    expect(applyDraft(mine, { ...IDEA }).transcript).toBe("top left: the year");
    expect(applyDraft(mine, { ...IDEA, transcript: "right: bars" }).transcript).toBe("right: bars");
  });

  it("creates the reel folder at `idea` from the card, as the create accept does", async () => {
    const card = applyDraft(EMPTY_DRAFT, IDEA);
    const made = must(await createReel(slugShown(card), { title: card.title, hook: card.hook, path: card.path }));
    const file = path.join(ROOT, "reels", slugShown(card), "reel.json");
    expect(existsSync(file)).toBe(true);
    expect(made.stage).toBe("idea");
    expect((JSON.parse(readFileSync(file, "utf8")) as { idea: { hook: string } }).idea.hook).toBe(IDEA.hook);
  });
});

describe("the moodboard prompts", () => {
  it("are three variations of the default technique, and t3 reads a frame transcript, text only", () => {
    expect(MOODBOARD_DEFAULT).toBe("t2");
    const three = moodboardPrompts(IDEA);
    expect(Array.isArray(three) && three.length).toBe(3);
    if (typeof three === "string") throw new Error(three);
    expect(new Set(three).size).toBe(3);
    for (const p of three) expect(p.startsWith(techniquePrompt(IDEA, "t2"))).toBe(true);
    expect(techniquePrompt(IDEA, "t2")).toContain(`TITLE: ${IDEA.title}`);
    expect(techniquePrompt(IDEA, "t1")).toContain(`titled "${IDEA.title}"`);
    expect(moodboardPrompts(IDEA, "t3")).toBe(NO_TRANSCRIPT);
    expect(moodboardPrompts({ ...IDEA, transcript: "  \n" }, "t3")).toBe(NO_TRANSCRIPT);
    const t3 = moodboardPrompts({ ...IDEA, transcript: "top left: the year\n\nright: ten bars, the leader gold" }, "t3");
    if (typeof t3 === "string") throw new Error(t3);
    expect(t3).toHaveLength(3);
    expect(t3[0]).toContain("- top left: the year\n- right: ten bars, the leader gold");
    // No technique speaks of an attached image any more but to say there is none.
    for (const t of ["t1", "t2"] as const) expect(techniquePrompt(IDEA, t)).not.toMatch(/attached/i);
    expect(t3[0]).toContain("no image is attached");
  });
});

describe("the agent door: reel_inbox and reel_turn", () => {
  let store: Store;
  beforeEach(() => {
    store = must(openKernel(":memory:")).store;
  });
  const deps = (): McpDeps => {
    const none = (): Promise<never> => Promise.reject(new Error("not reached in this test"));
    return { produce: () => { throw new Error("not reached"); }, part: none, board: none, library: none, store: () => ok(store) };
  };
  let n = 0;
  type ToolOut = { isError?: boolean; structuredContent: Record<string, unknown> };
  async function tool(mode: "family" | "operation", family: "read" | "launch", op: string, args: Record<string, unknown>): Promise<ToolOut> {
    const params = mode === "family" ? { name: `gt_${family}`, arguments: { op, ...args } } : { name: `gt_${family}_${op}`, arguments: args };
    const r = await answerRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params }, { agent: AGENT, deps: deps(), mode, version: "0.1.0" });
    const body = (await r.json()) as { result?: ToolOut; error?: unknown };
    expect(body.error).toBeUndefined();
    return body.result as ToolOut;
  }
  const say = (id: string, text: string) => {
    const thread = must(currentThread(store, REEL_CHAT, OP));
    must(appendSay(store, REEL_CHAT, { thread, turn: must(parseReelUserTurn({ id, from: "user", at: AT, text, here: { draft: EMPTY_DRAFT } })) }, OP));
    return thread;
  };

  it("holds the registry's rules with the new ops in it", () => {
    expect(registryFaults()).toEqual([]);
  });

  for (const mode of ["family", "operation"] as const) {
    it(`reads the person's line and files an answer whose proposals run nothing (${mode})`, async () => {
      const thread = say("u1", "a race of shipyards");
      const inbox = await tool(mode, "read", "reel_inbox", {});
      expect(inbox.isError).not.toBe(true);
      const messages = inbox.structuredContent["messages"] as { turn: { id: string; here: unknown } }[];
      expect(messages.map((m) => m.turn.id)).toEqual(["u1"]);
      expect(messages[0]?.turn.here).toEqual({ draft: EMPTY_DRAFT });

      const checked = await tool(mode, "launch", "reel_turn", { turn: { replyTo: "u1", pieces: [{ kind: "proposal", proposal: { id: "p1", verb: "create", input: {}, why: "go" } }] }, check: true });
      expect(checked.structuredContent).toMatchObject({ filed: false, checked: true, proposals: 1 });

      const filed = await tool(mode, "launch", "reel_turn", { turn: { id: "a1", replyTo: "u1", pieces: [{ kind: "text", text: "ships" }, { kind: "proposal", proposal: { id: "p1", verb: "draft", input: YARDS, why: "three lead changes" } }] } });
      expect(filed.structuredContent).toMatchObject({ thread, filed: true, turnId: "a1", proposals: 1 });
      // Filing a create or a draft proposal makes no reel: only the person's accept does.
      expect(existsSync(path.join(ROOT, "reels", slugShown(applyDraft(EMPTY_DRAFT, YARDS))))).toBe(false);
      expect(must(queryEvents(store, { type: [REEL_CHAT.events.turn], limit: 10 })).events).toHaveLength(1);
      // The canvas's ledger holds none of it.
      expect(must(queryEvents(store, { type: ["canvas.say", "canvas.turn"], limit: 10 })).events).toHaveLength(0);

      const stray = await tool(mode, "launch", "reel_turn", { turn: { replyTo: "nobody", pieces: [{ kind: "text", text: "?" }] } });
      expect(stray.isError).toBe(true);
    });
  }

  it("publishes the vocabulary from the door's own schemas", async () => {
    const g = (await tool("operation", "read", "reel_guide", {})).structuredContent;
    expect(g["proposalVerbs"]).toEqual(["draft", "moodboard", "create"]);
    expect(Object.keys(g["proposals"] as object)).toEqual(["draft", "moodboard", "create"]);
    expect(g["spends"]).toEqual(["moodboard"]);
  });
});
