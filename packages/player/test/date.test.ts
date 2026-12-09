import { describe, expect, it } from "vitest";

import { heartFlagName, type HeartMove } from "@gt/domain/gameHeart";
import { hereOf } from "@gt/domain/gamePlay";
import { choose, startPlay, type Play } from "@gt/domain/gameRun";

import { askShown, leaving, type Said } from "../src/date/said.ts";
import { askChoice, beatsOf, endingKind, leavingSets, reactionOf, retryPlay, warmthWith } from "../src/date/heart.ts";
import { answered, lastSaid, openTalk } from "../src/date/talk.ts";
import { DATE_GAME as G, dateReads } from "./dateGame.ts";

// THE DATE SCENE'S RULES (src/date), pure: the moves a talk leaves on the step out, the ask's verdict, the ending's way back,
// and the talk's log. The live seam is never reached: answers are written here.

const VALUES = G.mechanics?.heart?.values ?? [];
const interest = heartFlagName("mara", "interest");
const move = (value: string, delta: number, why = "w"): HeartMove => ({ value, delta, why });
const start = (): Play => {
  const p = startPlay(G);
  if (p === undefined) throw new Error("no start");
  return p;
};
const at = (p: Play, ...ids: string[]): Play => ids.reduce((q, id) => choose(G, q, id), p);
const here = (p: Play) => {
  const st = hereOf(p.walk);
  const screen = G.screens.find((s) => s.id === st?.screen);
  if (st === undefined || screen === undefined) throw new Error("nowhere");
  return { step: st, screen };
};

describe("the date game", () => {
  it("is a game the door takes", () => expect(dateReads()).toBe("ok"));
});

describe("moves ride the leaving step", () => {
  it("caps a talk's moves per value and spells them as adds on her flags", () => {
    const sets = leavingSets(VALUES, "mara", [move("interest", 2), move("interest", 1), move("comfort", -1), move("nope", 2)]);
    expect(sets).toEqual([
      { flag: interest, op: "add", value: 2 },
      { flag: heartFlagName("mara", "comfort"), op: "add", value: -1 },
    ]);
  });

  it("leaves nothing when heart is off, no role talked, or the moves cancel", () => {
    expect(leavingSets(undefined, "mara", [move("interest", 1)])).toBeUndefined();
    expect(leavingSets(VALUES, undefined, [move("interest", 1)])).toBeUndefined();
    expect(leavingSets(VALUES, "mara", [move("interest", 1), move("interest", -1)])).toBeUndefined();
  });

  it("takes the talk's moves onto the step its choice takes, and keeps them on the step", () => {
    const p = at(start(), "in");
    const said: Said = { at: here(p).step, roleId: "mara", talk: { ...openTalk([]), moves: [move("interest", 3, "she laughed")] } };
    const [id, moves] = leaving(G, here(p), said, "stay");
    const next = choose(G, p, id, undefined, moves);
    const step = hereOf(next.walk);
    expect(step?.screen).toBe("s-3");
    expect(step?.flags[interest]).toBe(4);
    expect(step?.via).toEqual({ choice: "stay", label: "Stay a while", moves: [{ flag: interest, op: "add", value: 2 }] });
  });

  it("does not carry a talk to a step it was not had on", () => {
    const p = at(start(), "in");
    const said: Said = { at: here(start()).step, roleId: "mara", talk: { ...openTalk([]), moves: [move("interest", 2)] } };
    expect(leaving(G, here(p), said, "stay")).toEqual(["stay"]);
  });
});

describe("the ask is the engine's", () => {
  const asked = at(start(), "in", "stay");
  it("says no under her flags as they start, whatever the player picked", () => {
    const ask = here(asked).screen.ask;
    expect(ask === undefined ? "none" : askChoice(ask, here(asked).step.flags)).toBe("no");
    expect(leaving(G, here(asked), undefined, "yes")).toEqual(["no"]);
    expect(askShown(G, here(asked), [{ id: "yes" }, { id: "no" }])).toEqual([{ id: "no" }]);
  });

  it("says yes once her interest is over three", () => {
    const warm = at(start(), "in");
    const said: Said = { at: here(warm).step, roleId: "mara", talk: { ...openTalk([]), moves: [move("interest", 2)] } };
    const [id, moves] = leaving(G, here(warm), said, "stay");
    const q = choose(G, warm, id, undefined, moves);
    expect(leaving(G, here(q), undefined, "no")).toEqual(["yes"]);
    expect(endingKind(G.screens, choose(G, q, "yes").walk)).toBe("yes");
  });
});

describe("back to the last beat", () => {
  it("goes back past the ask to the beat before it, with nothing ahead", () => {
    const end = choose(G, at(start(), "in", "stay"), "no");
    expect(endingKind(G.screens, end.walk)).toBe("no");
    const back = retryPlay(G.screens, end.walk);
    expect(back?.title).toBe("First words");
    expect(back?.play).toEqual({ walk: end.walk.slice(0, 2), line: 0, future: [] });
  });

  it("goes back to the beat a walk away left from", () => {
    const end = at(start(), "in", "leave");
    expect(retryPlay(G.screens, end.walk)?.play.walk.map((s) => s.screen)).toEqual(["s-1", "s-2"]);
  });

  it("lights the beats the walk reached and the one it stands in", () => {
    expect(beatsOf(G.screens, at(start(), "in").walk).map((b) => [b.title, b.reached, b.now])).toEqual([
      ["First sight", true, false],
      ["First words", true, true],
      ["The ask", false, false],
    ]);
  });
});

describe("a talk's log", () => {
  const warmth = (moves: readonly HeartMove[]): number => warmthWith(G, "mara", here(start()).step.flags, moves);
  const o = { turnsMax: 3, choiceIds: ["stay", "leave"], warmth };
  const tones = [
    { tone: "bold", text: "Show me." },
    { tone: "warm", text: "Whose hand was it?" },
    { tone: "playful", text: "A scandal." },
  ] as const;

  it("opens with her lines and the pose of the last", () => {
    expect(openTalk([{ text: "Stay.", pose: "glad" }])).toMatchObject({ rows: [{ who: "her", text: "Stay." }], opened: 1, pose: "glad" });
  });

  it("marks a line by what her answer did to her warmth", () => {
    const one = answered(openTalk([]), "What's under the varnish?", { say: "A second hand.", pose: "glad", moves: [move("interest", 2)], suggestions: tones }, o);
    expect(one.rows).toEqual([
      { who: "you", text: "What's under the varnish?", react: "loved" },
      { who: "her", text: "A second hand." },
    ]);
    const two = answered(one, "Worth much?", { say: "Hm.", moves: [move("curiosity", 1)] }, o);
    expect(two.rows[2]?.react).toBe("liked");
    expect(answered(two, "Again?", { say: "No.", moves: [move("comfort", -1)] }, o).rows[4]?.react).toBe("read");
    expect(reactionOf(0.3, 0.3)).toBe("read");
  });

  it("keeps three tones of suggestions and lets a two-tone set go", () => {
    const one = answered(openTalk([]), "Hi", { say: "Hello.", suggestions: tones }, o);
    expect(one.suggestions).toEqual(tones);
    expect(answered(one, "Hm", { say: "Yes?", suggestions: tones.slice(0, 2) }, o).suggestions).toEqual(tones);
  });

  it("gathers the moves over the talk and ends on no answer", () => {
    const one = answered(openTalk([]), "Hi", { say: "Hello.", moves: [move("interest", 1)] }, o);
    const two = answered(one, "And?", { say: "And.", moves: [move("interest", 1)] }, o);
    expect(two.moves).toHaveLength(2);
    const none = answered(two, "Well?", null, o);
    expect(none.live.end).toEqual({ kind: "none" });
    expect(lastSaid(none.rows)).toBe("And.");
  });
});
