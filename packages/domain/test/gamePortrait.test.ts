import { describe, expect, it } from "vitest";

import { gameStageOf, type Game, type Portrait, type Role, type Take } from "../src/game.ts";
import { portraitFor } from "../src/gamePortrait.ts";

// WHICH PORTRAIT A LINE SHOWS, AND WHAT A DRY RUN DOES NOT MAKE (spark game-engine WP-D).

const AT = "2026-12-08T10:00:00.000Z";
const p = (pose: Portrait["pose"], c: string): Portrait => ({ pose, blobSha: c.repeat(64), at: AT });

describe("portraitFor", () => {
  const glad = p("glad", "b");
  const neutral = p("neutral", "a");
  it("is the pose, else neutral, else none - never another feeling", () => {
    const role = { portraits: [glad, neutral] };
    expect(portraitFor(role, "glad")).toBe(glad);
    expect(portraitFor(role, undefined)).toBe(neutral);
    expect(portraitFor(role, "afraid")).toBe(neutral);
    expect(portraitFor({ portraits: [glad] }, "afraid")).toBeUndefined();
    expect(portraitFor({}, "glad")).toBeUndefined();
    expect(portraitFor(undefined, "glad")).toBeUndefined();
  });
});

describe("a game's stage", () => {
  const take: Take = { id: "t1", blobSha: "c".repeat(64), voiceId: "v", chars: 2, at: AT };
  const game = (role: Partial<Role>, t: Partial<Take>): Game => ({
    slug: "one",
    title: "One",
    concepts: [{ id: "c", title: "One", premise: "p", look: "l", roles: [], picked: true }],
    start: "s-1",
    flags: [],
    roles: [{ id: "ada", name: "Ada", card: "Ada, 30", voiceId: "v", ...role }],
    locations: [],
    screens: [{ id: "s-1", title: "One", happens: "x", locationId: "hall", roleIds: ["ada"], lines: [{ id: "l1", roleId: "ada", text: "Hi", takes: [{ ...take, ...t }] }], choices: [], image: { variants: [], picked: "v1" } }],
    createdAt: AT,
    updatedAt: AT,
  });
  it("is playable on a real voice and take; a dry voice is still casting, a dry take still lines", () => {
    expect(gameStageOf(game({}, {}))).toBe("playable");
    expect(gameStageOf(game({ voiceDry: true }, {}))).toBe("cast");
    expect(gameStageOf(game({}, { dry: true }))).toBe("lines");
  });
});
