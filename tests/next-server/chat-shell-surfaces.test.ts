import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { Result } from "@gt/domain/errors";

vi.mock("server-only", () => ({}));

const { waitingOf } = await import("../../app/(studio)/_chat/turns.ts");
const { fixtureReelThread, FIXTURE_IMAGE_SRC } = await import("../../app/(studio)/reels/new/_agent/fixtureThread.ts");
const { EMPTY_DRAFT } = await import("../../app/(studio)/reels/new/_agent/kinds.ts");
const { Conversation, REEL_LISTENER } = await import("../../app/(studio)/reels/new/_chat/Conversation.tsx");
const { fixtureThread } = await import("../../app/(studio)/scout/canvas/_agent/fixtureThread.ts");
const { CanvasStore } = await import("../../app/(studio)/scout/canvas/_canvas/store.ts");
const { Column } = await import("../../app/(studio)/scout/canvas/_canvas/ui/chat/Column.tsx");
const { fixtureCanvas } = await import("../../app/(studio)/scout/canvas/_port/fixture.ts");

import type { ReelCtx } from "../../app/(studio)/reels/new/_chat/ctx.ts";
import type { Thread } from "../../app/(studio)/scout/canvas/_canvas/ui/chat/useThread.ts";
import type { CanvasPort } from "../../app/(studio)/scout/canvas/_port/contract.ts";

// The scout canvas and /reels/new on the @gt/ui conversation shell (spark audio-compose-unify S3 WP7c), rendered on
// the server from each surface's scripted thread: the shell's Transcript draws the turns (one log, an agent frame per
// agent turn, a line per worded user turn, nothing for a press, the waiting mark on the last word), the surface's own
// pieces sit inside the frames, every proposal is the shell's ProposalFrame, and the bar is the shell's ChatBar with
// who listens. Nothing is filed and no store is opened.

const count = (html: string, needle: string): number => html.split(needle).length - 1;
const nope = async (): Promise<never> => {
  throw new Error("not in a render");
};

describe("/reels/new on the shell", () => {
  const turns = fixtureReelThread();
  const thread: ReelCtx["thread"] = { turns, presence: "nobody", error: null, waiting: waitingOf(turns), fresh: nope, sending: false, send: nope, answer: nope };
  const ctx: ReelCtx = { thread, draft: EMPTY_DRAFT, setDraft: () => undefined, srcOf: (img) => FIXTURE_IMAGE_SRC[img.sha] ?? "", moodboard: nope, create: nope, saveError: null };
  const html = renderToStaticMarkup(h(Conversation, { ctx }));

  it("draws the turns through the shell's transcript, a press drawing nothing", () => {
    expect(count(html, 'role="log"')).toBe(1);
    expect(count(html, 'data-role="agent-turn"')).toBe(turns.filter((t) => t.from === "agent").length);
    expect(count(html, 'data-role="user-turn"')).toBe(turns.filter((t) => t.from === "user" && t.text !== undefined).length);
    expect(count(html, 'aria-label="waiting for an answer"')).toBe(1);
  });

  it("draws every proposal in the shell's frame, the spend amber and the answered ones as their outcome", () => {
    expect(count(html, 'data-role="proposal"')).toBe(3);
    expect(html).toContain('aria-label="proposal: moodboard"');
    expect(html).toContain("ChatGPT seat · 3 image turns");
    expect(count(html, ">accepted<")).toBe(2);
    // The create proposal is still open: its two acts.
    expect(html).toContain(">Accept<");
    expect(html).toContain(">Dismiss<");
    // The draft proposal's path, the surface's own part of the frame.
    expect(html).toContain("Japan overtakes it in 1980");
  });

  it("keeps its own pieces in the frames and the shell's bar at the foot, with who listens", () => {
    expect(html).toContain('aria-label="concept images"');
    expect(count(html, 'data-role="composer-row"')).toBe(1);
    expect(html).toContain("nobody listening");
    expect(html).toContain(`start ${REEL_LISTENER} in Claude Code`);
  });
});

describe("the scout canvas column on the shell", async () => {
  const port = new Proxy({} as CanvasPort, { get: () => async (): Promise<Result<never>> => nope() });
  const v = await fixtureCanvas.view();
  if (!v.ok) throw new Error(v.error.message);
  const st = new CanvasStore(v.value, port);
  const turns = fixtureThread(st.scene);
  const thread: Thread = { turns, presence: "listening", error: null, sending: false, skipped: new Map(), waiting: waitingOf(turns), send: nope, answer: nope, show: () => undefined, fresh: nope };
  const html = renderToStaticMarkup(h(Column, { st, thread }));

  it("draws the turns through the shell's transcript", () => {
    expect(count(html, 'role="log"')).toBe(1);
    expect(count(html, 'data-role="agent-turn"')).toBe(turns.filter((t) => t.from === "agent").length);
    expect(count(html, 'data-role="user-turn"')).toBe(turns.filter((t) => t.from === "user" && t.text !== undefined).length);
    expect(count(html, 'aria-label="waiting for an answer"')).toBe(waitingOf(turns) === null ? 0 : 1);
  });

  it("keeps the map's pieces in the frames and every proposal in the shell's frame", () => {
    const proposals = turns.flatMap((t) => (t.from === "agent" ? t.pieces.filter((p) => p.kind === "proposal") : []));
    expect(count(html, 'data-role="proposal"')).toBe(proposals.length);
    expect(html).toContain('aria-label="places"');
    expect(html).toContain("<table");
    expect(html).toContain(">spends<");
    expect(html).toContain(">dismissed<");
  });
});
