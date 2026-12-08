// The casting board without a browser: where a key goes, what is loaded before it is asked for, one sound at a time,
// and what the markup says of a ready, a failed, a waiting and a dry candidate.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { SlateCandidateView, SlateRoundView } from "@gt/domain/voiceSlate";

import { Audition } from "../../src/components/audition/Audition.tsx";
import { byLine, byVoice, pressed, primed, rowsOf, runNext, runStart, startOf, stopAt, worded, type Stop } from "../../src/components/audition/board.ts";
import { DECK_MAX, openDeck, type DeckEvents, type Sound } from "../../src/components/audition/deck.ts";

const SPEECH = { model: "eleven_v4", settings: { stability: 0.5, similarity: 0.75 } };
const library = (n: number, over: Partial<SlateCandidateView> = {}): SlateCandidateView => ({
  id: `r1-v${n}`, source: "library", name: `Voice ${n}`, why: `why ${n}`, axis: `axis ${n}`, state: "ready",
  voices: [{ id: `r1-v${n}`, clips: [0, 1, 2].map((line) => ({ line, url: `/c/${n}-${line}`, lufs: -18 })) }],
  ...over,
});
const designed = (n: number): SlateCandidateView => ({
  id: `r1-v${n}`, source: "designed", name: "Designed: older", why: "an age nobody else has", axis: "older", about: "An old archivist.", state: "ready",
  voices: [1, 2, 3].map((p) => ({ id: `r1-v${n}-p${p}`, clips: [{ url: `/d/${n}-${p}`, lufs: -18 }] })),
});
const FAILED = library(2, { state: "failed", error: "elevenlabs 422: the voice was removed", voices: [{ id: "r1-v2", clips: [] }] });
const WAITING = library(3, { state: "waiting", voices: [{ id: "r1-v3", clips: [] }] });
const round = (candidates: readonly SlateCandidateView[], over: Partial<SlateRoundView> = {}): SlateRoundView => ({
  slateId: "sl-1", n: 1, at: "2026-12-08T10:00:00.000Z", brief: "a narrator", speech: SPEECH, candidates,
  lines: [{ register: "plain", text: "The bell tells you when the hour is up." }, { register: "dry", text: "[dryly] He was punctual all his life." }, { register: "quiet", text: "[quietly] Tallow was two." }],
  bill: { candidates: [{ id: "r1-v3", name: "Voice 3", characters: 1312 }], characters: 1312 },
  creditsUsed: 0, creditsRead: "unread", unreadCalls: 0, ...over,
});
const ROUND = round([library(1), FAILED, WAITING, library(4), designed(5)]);
const rows = rowsOf(ROUND);
const spot = (voiceId: string, line = 1) => ({ voiceId, line });

describe("where a key goes", () => {
  test("the next voice is on the same line, and what cannot be heard is stepped over", () => {
    expect(startOf(rows)).toEqual(spot("r1-v1", 0));
    expect(byVoice(rows, spot("r1-v1"), 1)).toEqual(spot("r1-v4"));
    expect(byVoice(rows, spot("r1-v4"), -1)).toEqual(spot("r1-v1"));
    expect(byVoice(rows, spot("r1-v1"), -1)).toEqual(spot("r1-v5-p3"));
  });

  test("a preview is one sound for every line, and the line is kept across it", () => {
    expect(stopAt(rows, spot("r1-v5-p2", 0))).toEqual(stopAt(rows, spot("r1-v5-p2", 2)));
    expect(byLine(rows, spot("r1-v5-p2"), 1, 3)).toEqual(spot("r1-v5-p2"));
    expect(byVoice(rows, spot("r1-v5-p3"), 1)).toEqual(spot("r1-v1", 1));
    expect(byLine(rows, spot("r1-v1", 2), 1, 3)).toEqual(spot("r1-v1", 0));
  });

  test("a run along a line compares like with like and stops at its end", () => {
    expect(runStart(rows, spot("r1-v4"), "line")).toEqual(spot("r1-v1"));
    expect(runNext(rows, spot("r1-v1"), "line", 3)).toEqual(spot("r1-v4"));
    expect(runNext(rows, spot("r1-v4"), "line", 3)).toBeUndefined();
    expect(runStart(rows, spot("r1-v5-p2"), "line")).toEqual(spot("r1-v5-p1"));
    expect(runNext(rows, spot("r1-v4"), "voice", 3)).toEqual(spot("r1-v4", 2));
    expect(runNext(rows, spot("r1-v4", 2), "voice", 3)).toBeUndefined();
  });

  test("every voice on the line is loaded before the next key, then the voice's other lines", () => {
    expect(primed(rows, spot("r1-v1"), 3).map((s) => s.key)).toEqual(["r1-v1/1", "r1-v4/1", "r1-v5-p1/all", "r1-v5-p2/all", "r1-v5-p3/all", "r1-v1/0", "r1-v1/2"]);
  });

  test("a verdict pressed twice is taken back, and neither half of a mark loses the other", () => {
    const kept = pressed("v", { voiceId: "v", words: "warm" }, "keep");
    expect(kept).toEqual({ voiceId: "v", verdict: "keep", words: "warm" });
    expect(pressed("v", kept, "keep")).toEqual({ voiceId: "v", words: "warm" });
    expect(worded("v", kept, "  ")).toEqual({ voiceId: "v", verdict: "keep" });
  });
});

type Fake = Sound & { readonly log: string[]; fire: (t: string) => void };
function fake(): Fake {
  const on = new Map<string, () => void>();
  const log: string[] = [];
  return { src: "", preload: "", currentTime: 0, duration: 4, error: null, log, play: () => (log.push("play"), Promise.resolve()), pause: () => void log.push("pause"), load: () => void log.push("load"), removeAttribute: (n) => void log.push(`drop ${n}`), addEventListener: (t, fn) => void on.set(t, fn), fire: (t) => on.get(t)?.() };
}
function deck() {
  const made: Fake[] = [];
  const on = { state: vi.fn(), ended: vi.fn(), failed: vi.fn(), clock: vi.fn(), length: vi.fn() } satisfies DeckEvents;
  const d = openDeck(() => { const f = fake(); made.push(f); return f; }, on);
  return { d, on, made };
}
const A: Stop = { key: "a/0", voiceId: "a", href: "/a" };
const B: Stop = { key: "b/0", voiceId: "b", href: "/b" };

describe("the deck", () => {
  afterEach(() => void vi.useRealTimers());

  test("a primed clip plays in the element that loaded it, and the one before stops", () => {
    const { d, made, on } = deck();
    d.prime([A, B]);
    expect(made.map((m) => [m.src, m.preload])).toEqual([["/a", "auto"], ["/b", "auto"]]);
    d.play(A);
    d.play(B);
    expect(made).toHaveLength(2);
    expect(made[0]?.log).toEqual(["play", "pause"]);
    expect(made[1]?.log).toEqual(["play"]);
    // The stopped clip's late events are nobody's.
    made[0]?.fire("ended");
    expect(on.ended).not.toHaveBeenCalled();
    made[1]?.fire("ended");
    expect(on.ended).toHaveBeenCalledExactlyOnceWith(B);
  });

  test("leaving stops the sound and lets go of every file", () => {
    const { d, made } = deck();
    d.prime([A, B]);
    d.play(A);
    d.release();
    for (const m of made) expect(m.log.slice(-3)).toEqual(["pause", "drop src", "load"]);
  });

  test("a clip that never sounds is failed in words, and a stop is not a failure", () => {
    vi.useFakeTimers();
    const { d, on } = deck();
    d.play(A);
    d.stop();
    vi.advanceTimersByTime(10_000);
    expect(on.failed.mock.calls.flat().filter((x) => x !== null)).toEqual([]);
    d.play(A);
    vi.advanceTimersByTime(10_000);
    expect(on.failed).toHaveBeenLastCalledWith("no answer from the player after 4 s · /a");
  });

  test("it never holds more players than a page may have", () => {
    const { d, made } = deck();
    d.prime(Array.from({ length: DECK_MAX + 5 }, (_, i) => ({ key: `${i}`, voiceId: "v", href: `/${i}` })));
    expect(made.filter((m) => !m.log.includes("drop src"))).toHaveLength(DECK_MAX);
  });
});

describe("what the board says", () => {
  const html = (r: SlateRoundView, over: object = {}) => renderToStaticMarkup(createElement(Audition, { who: "Narrator", round: r, keys: false, onMark: async () => undefined, onPick: async () => undefined, ...over }));

  test("every clip is named by voice and line, and a preview as all the lines in one", () => {
    const h = html(ROUND);
    expect(h).toContain('aria-label="play Voice 1, dry"');
    expect(h).toContain('aria-label="play Designed: older, preview 2, all 3 lines in one"');
    expect(h.match(/aria-label="play Designed: older, preview \d/g)).toHaveLength(3);
    expect(h).toContain('aria-label="casting Narrator, round 1"');
  });

  test("a failed candidate says the vendor's sentence and a waiting one its characters, among ready ones", () => {
    const h = html(ROUND);
    expect(h).toContain("elevenlabs 422: the voice was removed");
    expect(h).toContain("waiting · 1,312 characters");
    expect(h).not.toContain("play Voice 2, plain");
    expect(h).toContain('aria-label="keep, Voice 4"');
  });

  test("a dry round is called silence", () => {
    const job = { id: "j", state: "done", done: 1, total: 1 };
    expect(html(round([library(1)], { job: { ...job, dry: true } }))).toContain("dry round · silence");
    expect(html(round([library(1)], { job: { ...job, dry: false } }))).not.toContain("silence");
  });

  test("why a picked voice was not made stands by that voice, word for word", () => {
    const words = 'voice: 30 of 30 voice slots are used; "Narrator" needs a free one, or a Voice Library voice, which takes none';
    expect(html(ROUND, { making: { voiceId: "r1-v5-p2", state: "failed", error: words } }).replaceAll("&quot;", '"')).toContain(words);
  });

  test("a round that is only listened to has no verdict to press", () => {
    const h = html(round([library(1, { voices: [{ ...(library(1).voices[0] ?? { id: "", clips: [] }), mark: { voiceId: "r1-v1", verdict: "keep", words: "the one" } }] })]), { onMark: undefined, onPick: undefined });
    expect(h).not.toContain('aria-label="keep, ');
    expect(h).toContain("the one");
  });
});
