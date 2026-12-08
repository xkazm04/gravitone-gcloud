import { describe, expect, it } from "vitest";

import { speechOf } from "../src/voiceCast.ts";
import { composeSlate, designTextOf, libraryRefusal, marksOf, parseSlate, plainLineOf, voiceIdsOf, type LibraryVoice, type SlateInput, type VoiceSlate } from "../src/voiceSlate.ts";
import { axisKind, hasStrayBracket, namedIn, strangerTo, untagged } from "../src/voiceWords.ts";

// A CASTING SLATE'S DOOR (spark game-engine WP-V): what a model may put before the owner, whoever the model is. The bound
// round, against fake vendors, is tests/next-server/voice-slate.test.ts.

const row = (voiceId: string, name: string, over: Partial<LibraryVoice> = {}): LibraryVoice => ({ voiceId, name, ownerId: "owner-1", noticeDays: 730, ...over });
const ROWS = [row("VoiceCormac0001", "Cormac - Dry Irish storyteller"), row("VoiceGideon0002", "Gideon"), row("VoiceMarta00003", "Marta"), row("VoiceOdile00004", "Odile"), row("VoicePriced0005", "Priced", { customRate: true }), row("VoiceWatched006", "Watched", { moderated: true }), row("VoiceLeaving007", "Leaving", { endsAt: "2027-01-01T00:00:00.000Z" })];
const LIBRARY = new Map(ROWS.map((v) => [v.voiceId, v] as const));
const SCRIPT = "He was punctual. Every evening at six the lamps came up along the canal, one by one, and nobody asked who lit them.\nDon't open it.\nYou came back, then.";
const LINES = [
  { register: "plain", text: "Every evening at six the lamps came up along the canal, one by one, and nobody asked who lit them." },
  { register: "dry", text: "[dryly] He was punctual." },
  { register: "hushed", text: "[whispers] Don\u2019t open it." },
];
const lib = (voiceId: string, axis: string) => ({ voiceId, axis, why: "fits the brief" });
const DESIGNED = { description: "An old man with a soft Yorkshire accent, low and slow, gravel under the quiet words.", axis: "weight", why: "the far end" };
const CANDIDATES = [lib("VoiceCormac0001", "accent"), lib("VoiceGideon0002", "age"), lib("VoiceMarta00003", "gender"), DESIGNED];

const input = (over: Partial<SlateInput> = {}, ask: Record<string, unknown> = {}): SlateInput => ({ ask: { brief: "A lamplighter's narrator.", lines: LINES, candidates: CANDIDATES, ...ask }, n: 1, by: "agent", at: "2026-12-08T10:00:00.000Z", script: SCRIPT, library: LIBRARY, ...over });
const made = (i: SlateInput): VoiceSlate => {
  const r = composeSlate(i);
  if (!r.ok) throw r.error;
  return r.value;
};
const why = (i: SlateInput): string => {
  const r = composeSlate(i);
  return r.ok ? "accepted" : r.error.message;
};

describe("a first slate", () => {
  it("is made of library and designed candidates on the cast engine, its ids carrying the round", () => {
    const s = made(input());
    expect(s).toMatchObject({ id: "sl-1", n: 1, speech: { model: "eleven_v4", settings: { stability: 0.45, similarity: 0.8 } } });
    expect(s.candidates.flatMap(voiceIdsOf)).toEqual(["r1-v1", "r1-v2", "r1-v3", "r1-v4-p1", "r1-v4-p2", "r1-v4-p3"]);
    expect(s.candidates[0]).toMatchObject({ source: "library", voiceId: "VoiceCormac0001", voice: { source: "library", model: "eleven_v4", ownerId: "owner-1", noticeDays: 730 } });
    expect(plainLineOf(s)).toBe(0);
    expect(designTextOf(s)).not.toContain("[");
    expect(parseSlate(s)).toEqual({ ok: true, value: s });
  });

  it("reads lines from the role's own script, one register each, one untagged", () => {
    expect(why(input({}, { lines: [...LINES.slice(0, 2), { register: "warm", text: "Welcome home, darling." }] }))).toBe('slate: line 3 (warm) is not in the role\'s script: "Welcome home, darling."');
    expect(why(input({}, { lines: [LINES[0], LINES[1], { register: "Dry", text: "You came back, then." }] }))).toMatch(/repeats a register/);
    expect(why(input({}, { lines: LINES.map((l) => ({ ...l, text: l.text.startsWith("[") ? l.text : `[calm] ${l.text}` })) }))).toMatch(/every line carries a tag/);
    expect(why(input({}, { lines: LINES.slice(0, 2) }))).toMatch(/lines/);
    expect(why(input({ plainMin: 200 }))).toMatch(/plain line is 98 characters and needs 200/);
    expect(why(input({}, { lines: undefined }))).toMatch(/first round needs its 3-5 lines/);
  });

  it("refuses candidates that are all one kind of voice by their own axes", () => {
    expect(why(input({}, { candidates: CANDIDATES.map((c, i) => ({ ...c, axis: i % 2 === 0 ? "older" : "an Older voice" })) }))).toMatch(/all 4 candidates are one kind of voice/);
  });

  it("refuses a voice twice, by id or by description", () => {
    expect(why(input({}, { candidates: [...CANDIDATES, lib("VoiceGideon0002", "pace")] }))).toBe("slate: candidate 5 is the same voice as candidate 2");
    expect(why(input({}, { candidates: [...CANDIDATES, { ...DESIGNED, axis: "pace", description: ` ${DESIGNED.description.toUpperCase().toLowerCase()} ` }] }))).toMatch(/candidate 5 is/);
  });

  it("refuses a library voice with a custom rate, live moderation or an end date, and one no search answered", () => {
    for (const [id, says] of [["VoicePriced0005", /custom rate/], ["VoiceWatched006", /live moderation/], ["VoiceLeaving007", /withdrawn from the library on 2027-01-01/], ["VoiceUnknown008", /no recent library search/]] as const) expect(why(input({}, { candidates: [...CANDIDATES, lib(id, "pace")] }))).toMatch(says);
    expect(libraryRefusal(row("VoiceGideon0002", "Gideon"))).toBeUndefined();
  });

  it("refuses a description that names a person, and lets a place or an accent by", () => {
    const named = (description: string) => why(input({}, { candidates: [...CANDIDATES.slice(0, 3), { ...DESIGNED, description }] }));
    expect(named("A deep gravelly male voice in the manner of Morgan Freeman, warm and slow throughout.")).toMatch(/"Morgan", which reads as a person/);
    expect(namedIn("A woman from Glasgow, raised in New York. She speaks RP English with a trace of Norwegian.")).toBeUndefined();
    expect(namedIn("Sounds like the actor everyone knows from the trailers.")).toBe("Sounds like the actor");
  });

  it("hears 4 to 10, each either a voice or a description", () => {
    expect(why(input({}, { candidates: CANDIDATES.slice(0, 3) }))).toMatch(/hears 4-10 candidates, this one 3/);
    expect(composeSlate(input({}, { candidates: [...CANDIDATES.slice(0, 3), { ...DESIGNED, voiceId: "VoiceOdile00004" }] })).ok).toBe(false);
  });
});

describe("the slate that answers the owner's marks", () => {
  const first = made(input());
  const marks = [{ voiceId: "r1-v1", verdict: "keep" as const, words: "this, drier" }, { voiceId: "r1-v4-p2", verdict: "keep" as const }, { voiceId: "r1-v2", verdict: "no" as const }];
  const second = (ask: Record<string, unknown> = {}) => input({ n: 2, prior: { slate: first, marks } }, { lines: undefined, candidates: [lib("VoiceOdile00004", "pace"), lib("VoiceMarta00003", "gender")], ...ask });

  it("brings the kept voices along on the same lines, with the marks it answers", () => {
    const s = made(second());
    expect(s.lines).toEqual(first.lines);
    expect(s.candidates.map((c) => [c.id, c.from?.candidateId])).toEqual([["r2-v1", "r1-v1"], ["r2-v2", "r1-v4"], ["r2-v3", undefined], ["r2-v4", undefined]]);
    expect(s.candidates.flatMap(voiceIdsOf)).toEqual(["r2-v1", "r2-v2-p2", "r2-v3", "r2-v4"]);
    expect(s.after).toEqual({ slateId: "sl-1", marks });
    expect(marksOf(s, [])).toEqual([{ voiceId: "r2-v1", verdict: "keep", words: "this, drier" }, { voiceId: "r2-v2-p2", verdict: "keep" }]);
    expect(marksOf(s, [{ voiceId: "r2-v1", verdict: "no" }, { voiceId: "r2-v2-p2" }])).toEqual([{ voiceId: "r2-v1", verdict: "no" }]);
  });

  it("refuses other lines beside a kept voice, and a kept voice proposed again", () => {
    expect(why(second({ lines: [LINES[0], LINES[1], { register: "flat", text: "You came back, then." }] }))).toMatch(/came along from sl-1/);
    expect(why(second({ candidates: [lib("VoiceCormac0001", "pace"), lib("VoiceOdile00004", "age")] }))).toBe("slate: candidate 1 is the same voice as Cormac");
  });
});

describe("the words", () => {
  it("compares a line with the script by its words", () => {
    expect(untagged("[softly] Go  on.")).toBe("Go on.");
    expect(strangerTo(SCRIPT, "[x] Dont open it!")).toBeUndefined();
    expect(hasStrayBracket("[ok] fine")).toBe(false);
    expect(hasStrayBracket("fine [")).toBe(true);
    expect(axisKind("An older voice")).toBe(axisKind("older"));
  });

  it("speaks a cast with no facts on eleven_v3, and one with facts on its own engine and settings", () => {
    expect(speechOf({ voiceId: "v" })).toEqual({ voiceId: "v", model: "eleven_v3" });
    expect(speechOf({ voiceId: "v", voice: { source: "library", name: "N", model: "eleven_v4", settings: { stability: 0.45, similarity: 0.8 } } })).toEqual({ voiceId: "v", model: "eleven_v4", settings: { stability: 0.45, similarity: 0.8 } });
  });
});
