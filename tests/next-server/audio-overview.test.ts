// THE AUDIO OVERVIEW'S CARDS (spark audio-compose-unify WP1): what comes out of each room, what is in it now, and the
// card that draws both.
//   · every desk room but the overview has an outcome line, the work its subject, at most twelve words (hintWords -
//     the same counter the narration gate reads);
//   · each room's state says a count, the newest work or the work's absence, from the rows its store holds;
//   · readRoomStates reads every room on its own: a store that throws leaves THAT room with no state, never a crash
//     and never a stand-in, and the others still read;
//   · RoomCard draws no foot without a state, and no click handler without onOpen (so a server component may draw it).
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const gate = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-audio-overview-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return { dir, huntsFail: false, ledgerFail: false };
});

const verdict = (provider: string, takeId: string, extra: object = {}) => ({ takeId, kind: "music", provider, origin: "generated", parentId: null, ratings: {}, reasons: [], verdict: "kept", ...extra });

vi.mock("../../lib/sound/store.ts", async (orig) => ({
  ...(await orig<object>()),
  readHunts: async () => {
    if (gate.huntsFail) throw new Error("hunts.json: Unexpected token");
    return {
      version: 1,
      hunts: [
        { id: "hn-1", kind: "music", nodes: [{ winner: false }, { winner: true }] },
        { id: "hn-2", kind: "music", nodes: [{ winner: false }] },
        { id: "hn-3", kind: "sfx", nodes: [] },
      ],
    };
  },
  readLedger: async () => {
    if (gate.ledgerFail) throw new Error("ledger.json: Unexpected end of JSON input");
    return {
      verdicts: [verdict("suno", "a"), verdict("suno", "b"), verdict("suno", "c"), verdict("elevenlabs", "d"), verdict("elevenlabs", "e"), verdict("local", "f", { origin: "fixture" })],
      lessons: [{ id: "ls-1", kind: "music" }, { id: "ls-2", kind: "sfx" }],
    };
  },
}));

import { rmSync } from "node:fs";

import { RoomCard } from "@gt/ui/components/room-card/RoomCard.tsx";
import { hintWords, HINT_WORDS } from "@gt/ui/components/hint/words.ts";

import { closeKernel } from "../../lib/kernelStore.ts";
import { SECTIONS } from "../../app/(studio)/audio/_audio/desk.ts";
import { OUTCOMES } from "../../app/(studio)/audio/_overview/outcomes.ts";
import { readRoomStates } from "../../app/(studio)/audio/_overview/read.ts";
import { ABSENT, age, composeState, coverState, huntState, providersAtFloor, releaseState, strengthsState } from "../../app/(studio)/audio/_overview/roomState.ts";

afterAll(() => {
  closeKernel();
  rmSync(gate.dir, { recursive: true, force: true });
});

const NOW = Date.parse("2026-11-22T12:00:00.000Z");

describe("outcomes", () => {
  it("every desk room but the overview has one line, and no other key", () => {
    const rooms = SECTIONS.map((s) => s.id).filter((id) => id !== "overview");
    expect(Object.keys(OUTCOMES).sort()).toEqual([...rooms].sort());
  });
  it("every line and every absence is held to the twelve-word rule", () => {
    for (const line of [...Object.values(OUTCOMES), ...Object.values(ABSENT)]) expect(hintWords(line), line).toBeLessThanOrEqual(HINT_WORDS);
  });
});

describe("room states", () => {
  it("compose: the newest conversation, its answers and its age; else its absence", () => {
    expect(composeState({ title: "Night drive", answers: 3, at: "2026-11-22T10:00:00.000Z" }, NOW)).toEqual({ kind: "latest", title: "Night drive", meta: "3 answers · 2 h ago" });
    expect(composeState({ title: "One", answers: 1, at: "not a time" }, NOW)).toEqual({ kind: "latest", title: "One", meta: "1 answer" });
    expect(composeState(null, NOW)).toEqual({ kind: "none", label: "no conversation yet" });
  });
  it("age is coarse and never negative", () => {
    expect(age("2026-11-22T12:00:20.000Z", NOW)).toBe("just now");
    expect(age("2026-11-22T11:15:00.000Z", NOW)).toBe("45 min ago");
    expect(age("2026-11-19T12:00:00.000Z", NOW)).toBe("3 d ago");
  });
  it("cover: the covers judging; with none, the newest cover's state", () => {
    expect(coverState([{ title: "a", state: "judging" }, { title: "b", state: "judging" }, { title: "c", state: "picked" }])).toEqual({ kind: "count", value: 2, label: "judging" });
    expect(coverState([{ title: "Stay Here", state: "rendering" }])).toEqual({ kind: "latest", title: "Stay Here", meta: "rendering" });
    expect(coverState([])).toEqual({ kind: "none", label: "no cover yet" });
  });
  it("hunt: only the hunts no take was crowned in", () => {
    expect(huntState([{ nodes: [{ winner: true }] }, { nodes: [] }])).toEqual({ kind: "count", value: 1, label: "open hunt" });
    expect(huntState([{ nodes: [{ winner: true }] }])).toEqual({ kind: "none", label: "no open hunt" });
  });
  it("strengths: providers at the floor, fixtures and bare versions not counted", () => {
    const rows = [
      { kind: "music", provider: "suno", origin: "generated" },
      { kind: "music", provider: "suno", origin: "fixture" },
      { kind: "music", provider: "suno", origin: "suno-return" },
      { kind: "sfx", provider: "suno", origin: "generated" },
    ];
    expect(providersAtFloor(rows, "music", (r) => r.origin === "suno-return", 2)).toBe(0);
    expect(providersAtFloor(rows, "music", () => false, 2)).toBe(1);
    expect(strengthsState(0)).toEqual({ kind: "none", label: "no provider at three takes yet" });
  });
  it("release: the newest release's title, kind and status", () => {
    const track = { durationS: 200 } as never;
    expect(releaseState({ title: "Stay Here", tracks: [track], status: "draft" })).toEqual({ kind: "latest", title: "Stay Here", meta: "single · draft" });
    expect(releaseState({ title: " ", tracks: [track, track, track, track], status: "ready" })).toEqual({ kind: "latest", title: "untitled", meta: "EP · ready" });
    expect(releaseState(null)).toEqual({ kind: "none", label: "no release yet" });
  });
});

describe("readRoomStates", () => {
  it("reads every room it owns from the stores, the live side empty", async () => {
    const states = await readRoomStates({ kind: "music", source: "live", nowMs: NOW });
    expect(states).toEqual({
      compose: { kind: "none", label: "no conversation yet" },
      cover: { kind: "none", label: "no cover yet" },
      hunt: { kind: "count", value: 1, label: "open hunt" },
      strengths: { kind: "count", value: 1, label: "provider" },
      lessons: { kind: "count", value: 1, label: "signed" },
      batch: { kind: "none", label: "no batch yet" },
      release: { kind: "none", label: "no release yet" },
    });
  });
  it("a store that throws leaves only its own rooms without a state", async () => {
    gate.huntsFail = true;
    gate.ledgerFail = true;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const states = await readRoomStates({ kind: "music", source: "live", nowMs: NOW });
      expect(Object.keys(states).sort()).toEqual(["batch", "compose", "cover", "release"]);
      expect(quiet.mock.calls.map((c) => String(c[0]))).toEqual(expect.arrayContaining([expect.stringContaining("the hunt state did not read: hunts.json"), expect.stringContaining("the strengths state did not read")]));
    } finally {
      gate.huntsFail = false;
      gate.ledgerFail = false;
      quiet.mockRestore();
    }
  });
  it("the fixture side reads the scripted conversation and release", async () => {
    const states = await readRoomStates({ kind: "music", source: "fixture", nowMs: NOW });
    expect(states.compose?.kind).toBe("latest");
    expect(states.release).toMatchObject({ kind: "latest", meta: expect.stringMatching(/^(single|EP|album) · /) });
  });
});

describe("RoomCard", () => {
  it("draws the foot only when a state is given, and a handler only with onOpen", () => {
    const bare = renderToStaticMarkup(h(RoomCard, { href: "/audio?s=batch", name: "Batch", outcome: "One brief rendered N times.", room: "batch" }));
    expect(bare).toContain('href="/audio?s=batch"');
    expect(bare).toContain('data-room="batch"');
    expect(bare).not.toContain("foot");
    expect(bare).not.toContain("<svg");
    const full = renderToStaticMarkup(h(RoomCard, { href: "/audio?s=compose&start=hunt", name: "Hunt", glyph: "hunt", outcome: "One idea branches.", state: h("span", null, "no open hunt") }));
    expect(full).toContain("<svg");
    expect(full).toMatch(/class="[^"]*foot[^"]*"><span>no open hunt<\/span>/);
  });
});
