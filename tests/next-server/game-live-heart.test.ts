// HER HEART ON A LIVE TURN (lib/games/live.ts, spark dating-sim WP-B). The seat is a stub `reason` handed through the deps:
// nothing is spawned, nothing is billed. What these prove: her heart rides the prompt (revealed secrets only), a game
// without the mechanic sends the prompt it sent before byte for byte, the answer's door keeps three-tone suggestions and
// known moves only, and an ask screen's outcome is the engine's verdict whatever the model named.

import { createHash } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import type { Game, Screen } from "@gt/domain/game";

import { cliArgs } from "../../lib/claudeCli.ts";
import { answerOf, askLive, LIVE_HEART_SCHEMA, LIVE_SCHEMA, livePrompt, liveScene, promptText, type ReasonFn } from "../../lib/games/live.ts";
import { __resetLiveRate } from "../../lib/games/liveRate.ts";
import { SEAT_TURNS } from "../../lib/text/providers/claudeCli.ts";
import type { TextRequest, TextResult } from "../../lib/text/types.ts";

const AT = "2026-12-09T10:00:00.000Z";

type Seat = { answer: unknown; requests: TextRequest[] };
const seat: Seat = { answer: {}, requests: [] };
const reason: ReasonFn = async (req) => {
  seat.requests.push(req);
  return { text: JSON.stringify(seat.answer), json: seat.answer, provenance: { provider: "claude-cli", model: "stub" } } as unknown as TextResult;
};

beforeEach(() => {
  seat.answer = {};
  seat.requests = [];
  __resetLiveRate();
});

const talk: Screen = {
  id: "s-2",
  title: "The bookshop",
  happens: "Mara shelves poetry while rain runs down the window.",
  locationId: "shop",
  roleIds: ["mara"],
  lines: [],
  choices: [
    { id: "stay", label: "Stay and help", to: "s-3" },
    { id: "leave", label: "Say goodbye", to: "s-3" },
  ],
  live: { roleId: "mara", goal: "Get her talking about the book in her hands.", turnsMax: 4, facts: [{ text: "The shop was her grandmother's." }] },
};
const ask: Screen = {
  id: "s-3",
  title: "Closing time",
  happens: "Mara turns the sign to closed.",
  locationId: "shop",
  roleIds: ["mara"],
  lines: [],
  choices: [
    { id: "yes", label: "She says yes", to: "s-2" },
    { id: "no", label: "She says no", to: "s-2" },
  ],
  live: { roleId: "mara", goal: "Ask her to dinner.", turnsMax: 2, facts: [] },
  ask: { roleId: "mara", yes: { flag: "heart-mara-interest", op: "gt", value: 2 } },
};
const HEART_GAME: Game = {
  slug: "bookshop",
  title: "The Bookshop",
  concepts: [],
  start: "s-2",
  flags: [
    { name: "heart-mara-interest", type: "int", initial: 0, min: 0, max: 6, about: "mara", heart: "interest" },
    { name: "heart-mara-comfort", type: "int", initial: 0, min: 0, max: 6, about: "mara", heart: "comfort" },
  ],
  roles: [
    {
      id: "mara",
      name: "Mara",
      card: "Thirty-four, runs the bookshop, dry humour, reads in three languages.",
      heart: {
        wants: "Someone who notices the small things.",
        values: ["patience", "curiosity about books"],
        dislikes: ["showing off", "talking over her"],
        secrets: [
          { text: "She almost sold the shop last winter.", secret: true, revealWhen: { flag: "heart-mara-comfort", op: "gt", value: 3 } },
          { text: "She writes poems she shows nobody.", secret: true },
        ],
      },
    },
  ],
  locations: [{ id: "shop", name: "Bookshop", card: "Warm, cramped, smells of paper." }],
  screens: [talk, ask],
  mechanics: { live: { turnsMax: 4 }, heart: { values: [{ id: "interest", name: "Interest", max: 6 }, { id: "comfort", name: "Comfort", max: 6, what: "she feels at ease with them" }] } },
  world: { tone: "A rainy harbour town, gentle and adult, nothing sexual.", limits: ["no real people"] },
  createdAt: AT,
  updatedAt: AT,
};
const COLD = { "heart-mara-interest": 1, "heart-mara-comfort": 1 };
const WARM = { "heart-mara-interest": 4, "heart-mara-comfort": 5 };
const THREE = [
  { tone: "playful", text: "Is that a first edition or are you just pleased to see me?" },
  { tone: "bold", text: "Read me your favourite line." },
  { tone: "warm", text: "You look at home here." },
];

describe("her heart in the live turn", () => {
  it("the prompt carries her wants, values, dislikes, the world, and only the secrets that hold now", async () => {
    const t = await promptText();
    const cold = liveScene(HEART_GAME, "s-2", COLD);
    const warm = liveScene(HEART_GAME, "s-2", WARM);
    if (!t.ok || !cold.ok || !warm.ok) throw new Error("setup");
    const coldText = livePrompt(t.value, cold.value, [], "Hi");
    const warmText = livePrompt(t.value, warm.value, [], "Hi");
    for (const p of [coldText, warmText]) {
      expect(p).toContain("Someone who notices the small things.");
      expect(p).toContain("- curiosity about books");
      expect(p).toContain("- talking over her");
      expect(p).toContain("A rainy harbour town");
      expect(p).toContain("- no real people");
      expect(p).toContain("`interest` - Interest");
      // A value's meaning rides beside its name; a value without one is sent by name alone.
      expect(p).toContain("`comfort` - Comfort: she feels at ease with them");
      expect(p).toContain("`interest` - Interest\n");
      expect(p).toContain('"tone": "playful"');
      expect(p).not.toContain("{{");
      // A secret with no revealWhen is never given.
      expect(p).not.toContain("poems she shows nobody");
    }
    expect(coldText).not.toContain("almost sold the shop");
    expect(warmText).toContain("She almost sold the shop last winter.");
  });

  it("a game without the mechanic sends the prompt it sent before, byte for byte", async () => {
    // The sha256 of this fixture's prompt under pipeline/GAME-LIVE-PROMPT.md as it stood at 0ebb5609, before the heart
    // sections were added (measured 2026-12-09, 1754 characters). An edit to the prompt's shared text changes it on purpose.
    const plain: Game = {
      slug: "lantern",
      title: "The Lantern Quarter",
      concepts: [],
      start: "s-7",
      flags: [{ name: "hale_trust", type: "int", initial: 0, min: 0, max: 5 }],
      roles: [{ id: "hale", name: "Hale", card: "A tired constable in a wet coat." }],
      locations: [{ id: "station", name: "Constabulary", card: "Grey." }],
      screens: [
        {
          id: "s-7",
          title: "Interview Room",
          happens: "Hale sits across the table.",
          locationId: "station",
          roleIds: ["hale"],
          lines: [],
          choices: [{ id: "trusts", label: "Hale opens up", to: "s-7" }],
          live: { roleId: "hale", goal: "Find out where Hale was.", turnsMax: 3, facts: [{ text: "Hale was a constable." }, { text: "Hale saw the fire.", secret: true, revealWhen: { flag: "hale_trust", op: "gt", value: 2 } }] },
        },
      ],
      mechanics: { live: { turnsMax: 3 } },
      createdAt: AT,
      updatedAt: AT,
    };
    const t = await promptText();
    const s = liveScene(plain, "s-7", { hale_trust: 3 });
    if (!t.ok || !s.ok) throw new Error("setup");
    expect(s.value.heart).toBeUndefined();
    const p = livePrompt(t.value, s.value, [{ who: "player", text: "Hi" }, { who: "role", text: "Evening." }], "Where were you?");
    expect(p.length).toBe(1754);
    expect(createHash("sha256").update(p).digest("hex")).toBe("e28c264b0a65ff1f4fc917a61e5041e583a9ee29ddb990c2757a51378c1e6134");
    // Heart switched on but the speaker has no heart: still the old prompt.
    const noHeart = liveScene({ ...plain, mechanics: { live: { turnsMax: 3 }, heart: { values: [] } } }, "s-7", { hale_trust: 3 });
    if (!noHeart.ok) throw new Error("setup");
    expect(livePrompt(t.value, noHeart.value, [{ who: "player", text: "Hi" }, { who: "role", text: "Evening." }], "Where were you?")).toBe(p);
  });

  it("the door keeps three suggestions of three tones, in tone order, and drops a set of two", () => {
    const three = answerOf({ say: "Mm?", suggestions: THREE }, [], { values: ["interest"] });
    expect(three?.suggestions?.map((s) => s.tone)).toEqual(["bold", "warm", "playful"]);
    const two = answerOf({ say: "Mm?", suggestions: THREE.slice(0, 2) }, [], { values: ["interest"] });
    expect(two).toEqual({ say: "Mm?" });
    const repeated = answerOf({ say: "Mm?", suggestions: [THREE[0], THREE[0], THREE[1]] }, [], { values: ["interest"] });
    expect(repeated).toEqual({ say: "Mm?" });
    const long = answerOf({ say: "Mm?", suggestions: [THREE[0], THREE[1], { tone: "warm", text: "x".repeat(121) }] }, [], { values: ["interest"] });
    expect(long).toEqual({ say: "Mm?" });
    // Without the heart the keys are not read at all.
    expect(answerOf({ say: "Mm?", suggestions: THREE, moves: [{ value: "interest", delta: 1, why: "x" }] }, [])).toEqual({ say: "Mm?" });
  });

  it("moves are kept only for known values with whole deltas in range", () => {
    const a = answerOf(
      {
        say: "You noticed.",
        moves: [
          { value: "interest", delta: 1, why: "he noticed the spine" },
          { value: "lust", delta: 2, why: "unknown value" },
          { value: "comfort", delta: 3, why: "out of range" },
          { value: "comfort", delta: 1.5, why: "not whole" },
          { value: "comfort", delta: 0, why: "no move" },
          { value: "comfort", delta: -2, why: "x".repeat(121) },
          { value: "comfort", delta: -1, why: "he talked over her" },
          "nonsense",
        ],
      },
      [],
      { values: ["interest", "comfort"] },
    );
    expect(a?.moves).toEqual([
      { value: "interest", delta: 1, why: "he noticed the spine" },
      { value: "comfort", delta: -1, why: "he talked over her" },
    ]);
    expect(answerOf({ say: "Hm.", moves: "up" }, [], { values: ["interest"] })).toEqual({ say: "Hm." });
  });

  it("a heart turn asks with the heart schema and brings suggestions and moves back; a plain one keeps the old schema", async () => {
    seat.answer = { say: "It was my grandmother's.", pose: "glad", suggestions: THREE, moves: [{ value: "interest", delta: 2, why: "asked about the shop" }] };
    const r = await askLive({ game: HEART_GAME, screenId: "s-2", flags: COLD, history: [], text: "Whose shop is this?" }, { reason });
    expect(r.ok && r.value?.suggestions).toHaveLength(3);
    expect(r.ok && r.value?.moves).toEqual([{ value: "interest", delta: 2, why: "asked about the shop" }]);
    expect(seat.requests[0]?.schema).toBe(LIVE_HEART_SCHEMA);
    __resetLiveRate();
    const { heart: _h, ...plainRole } = HEART_GAME.roles[0]!;
    await askLive({ game: { ...HEART_GAME, roles: [plainRole] }, screenId: "s-2", flags: COLD, history: [], text: "Hi" }, { reason });
    expect(seat.requests[1]?.schema).toBe(LIVE_SCHEMA);
  });

  it("an ask screen's outcome is the engine's verdict whatever the model named, and it gets no suggestions", async () => {
    seat.answer = { say: "I'd like that.", outcome: "yes", suggestions: THREE };
    const no = await askLive({ game: HEART_GAME, screenId: "s-3", flags: COLD, history: [], text: "Dinner tomorrow?" }, { reason });
    expect(no).toEqual({ ok: true, value: { say: "I'd like that.", outcome: "no" } });
    expect(seat.requests[0]?.prompt).toContain("your answer is no. Give it in this reply");
    expect(seat.requests[0]?.prompt).not.toContain('"tone": "playful"');
    expect(seat.requests[0]?.prompt).toContain("not meet them");
    __resetLiveRate();
    seat.answer = { say: "Not tonight.", outcome: "no" };
    const yes = await askLive({ game: HEART_GAME, screenId: "s-3", flags: WARM, history: [], text: "Dinner tomorrow?" }, { reason });
    expect(yes).toEqual({ ok: true, value: { say: "Not tonight.", outcome: "yes" } });
    expect(seat.requests[1]?.prompt).toContain("your answer is yes. Give it in this reply");
    __resetLiveRate();
    seat.answer = { say: "Hm." };
    const silent = await askLive({ game: HEART_GAME, screenId: "s-3", flags: WARM, history: [], text: "Dinner?" }, { reason });
    expect(silent.ok && silent.value?.outcome).toBe("yes");
  });
});

describe("the seat's per-turn model and effort", () => {
  it("the live play turns take Sonnet; every other turn keeps the default argv", () => {
    expect(SEAT_TURNS["game-live"]).toEqual({ model: "sonnet", effort: "low" });
    expect(SEAT_TURNS["game-bank-match"]).toEqual({ model: "sonnet", effort: "low" });
    expect(SEAT_TURNS["game-world"]).toEqual({ model: "sonnet", effort: "medium" });
    expect(SEAT_TURNS["edit-plan"]).toBeUndefined();
    const plain = cliArgs(false);
    expect(plain.slice(0, 7)).toEqual(["-p", "--output-format", "json", "--model", "claude-opus-5", "--effort", "high"]);
    const fast = cliArgs(false, { model: "sonnet", effort: "low" });
    expect(fast.slice(3, 7)).toEqual(["--model", "sonnet", "--effort", "low"]);
    expect(fast.slice(7)).toEqual(plain.slice(7));
  });
});
