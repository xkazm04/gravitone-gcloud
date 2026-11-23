// The conversation shell (spark audio-compose-unify S3): what a transcript draws of each turn and where the waiting
// mark goes, that the bar holds at most one control row over the line, a proposal's acts and its answered state with
// a failure verbatim, and a drawer that shows the last turn alone while closed.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { ChatBar } from "../../src/components/conversation/ChatBar.tsx";
import { ChatDrawer } from "../../src/components/conversation/ChatDrawer.tsx";
import { Presence } from "../../src/components/conversation/Presence.tsx";
import { ProposalFrame } from "../../src/components/conversation/ProposalFrame.tsx";
import { Transcript, type TranscriptTurn } from "../../src/components/conversation/Transcript.tsx";

const html = (el: Parameters<typeof renderToStaticMarkup>[0]): string => renderToStaticMarkup(el);
const noop = (): void => {};

const TURNS: readonly TranscriptTurn[] = [
  { id: "u1", from: "user", text: "why is kids drying up" },
  { id: "a1", from: "agent" },
  { id: "u2", from: "user" },
  { id: "u3", from: "user", text: "and comedy?" },
];

describe("Transcript", () => {
  test("oldest first: the person's words, the surface's body in an agent frame, a wordless press drawn as nothing", () => {
    const t = html(h(Transcript<TranscriptTurn>, { turns: TURNS, waiting: null, agent: (x) => h("b", null, `body ${x.id}`) }));
    expect(t).toContain('role="log"');
    expect(t.indexOf("why is kids drying up")).toBeLessThan(t.indexOf("body a1"));
    expect(t.indexOf("body a1")).toBeLessThan(t.indexOf("and comedy?"));
    expect(t.match(/data-role="user-turn"/g)?.length).toBe(2);
    expect(t.match(/data-role="agent-turn"/g)?.length).toBe(1);
  });

  test("the waiting mark sits beside the one line named, and nowhere while nothing waits", () => {
    const w = html(h(Transcript<TranscriptTurn>, { turns: TURNS, waiting: "u3", agent: () => null }));
    expect(w.match(/waiting for an answer/g)?.length).toBe(1);
    expect(w.indexOf("waiting for an answer")).toBeGreaterThan(w.indexOf("and comedy?"));
    expect(html(h(Transcript<TranscriptTurn>, { turns: TURNS, waiting: null, agent: () => null }))).not.toContain("waiting for an answer");
  });

  test("a surface's user renderer replaces the words", () => {
    const u = html(h(Transcript<TranscriptTurn>, { turns: TURNS.slice(0, 1), waiting: null, agent: () => null, user: () => h("i", null, "keep · take a") }));
    expect(u).toContain("<i>keep · take a</i>");
    expect(u).not.toContain("why is kids");
  });
});

describe("Presence and ChatBar", () => {
  test("listening is a lit chip; nobody names the listener to start only when given", () => {
    expect(html(h(Presence, { presence: "listening" }))).toContain("listening");
    expect(html(h(Presence, { presence: "nobody" }))).not.toContain("who listens");
    expect(html(h(Presence, { presence: "nobody", listener: "/studio-agent" }))).toContain("start /studio-agent in Claude Code");
  });

  test("the bar: presence before the line, the tray row over it only when one is given", () => {
    const base = { label: "message to the agent", value: "", onChange: noop, onSend: noop };
    const bare = html(h(ChatBar, { ...base, presence: null }));
    expect(bare).toContain('data-role="composer-row"');
    expect(bare).not.toContain("listening");
    const full = html(h(ChatBar, { ...base, presence: "listening", tray: h("button", { type: "button" }, "send verdict") }));
    expect(full.indexOf("send verdict")).toBeLessThan(full.indexOf("listening"));
    expect(full.indexOf("listening")).toBeLessThan(full.indexOf("<textarea"));
  });
});

describe("ProposalFrame", () => {
  const p = { verb: "draft", title: "Ships · who builds the most", why: "the lead changes four times", onAccept: noop, onDismiss: noop };

  test("waiting: title, reason, both acts; a spend turns accept amber and names its vendors", () => {
    const w = html(h(ProposalFrame, { ...p, answered: null }));
    expect(w).toContain('aria-label="proposal: draft"');
    expect(w).toContain("Accept");
    expect(w).toContain("Dismiss");
    expect(html(h(ProposalFrame, { ...p, answered: null, spends: "ChatGPT seat · 3 image turns" }))).toContain("ChatGPT seat · 3 image turns");
  });

  test("no accept act when the body holds the confirm", () => {
    const { onAccept: _a, ...rest } = p;
    expect(html(h(ProposalFrame, { ...rest, answered: null }))).not.toContain("Accept");
  });

  test("answered: the outcome chip and no acts; a failure carries its error verbatim; labels follow the surface's acts", () => {
    const f = html(h(ProposalFrame, { ...p, answered: { outcome: "failed", error: "parseIdea: the hook is empty" } }));
    expect(f).toContain("failed");
    expect(f).toContain("parseIdea: the hook is empty");
    expect(f).not.toContain("Accept");
    expect(html(h(ProposalFrame, { ...p, answered: { outcome: "accepted" }, outcomeLabels: { accepted: "kept" } }))).toContain("kept");
  });
});

describe("ChatDrawer", () => {
  const d = { onOpen: noop, count: 3, children: h("div", null, "the whole transcript"), last: h("div", null, "the last turn"), bar: h("div", null, "the bar") };

  test("closed: the last turn and the bar; open: the transcript and the bar", () => {
    const closed = html(h(ChatDrawer, { ...d, open: false }));
    expect(closed).toContain("the last turn");
    expect(closed).not.toContain("the whole transcript");
    expect(closed).toContain('aria-expanded="false"');
    const open = html(h(ChatDrawer, { ...d, open: true }));
    expect(open).toContain("the whole transcript");
    expect(open).not.toContain("the last turn");
    expect(open.indexOf("the whole transcript")).toBeLessThan(open.indexOf("the bar"));
  });
});
