import { describe, expect, it } from "vitest";

import { DEFAULT_PREFS, emptyProfile, mergeProfiles, SAVE_SLOT_RE, type GameSave } from "../src/gameSave.ts";
import { parseGameSave, parsePrefs, parseProfile } from "../src/gameSave.schema.ts";
import { lineHash, seenKey } from "../src/gameText.ts";
import { musicOf, weatherOf } from "../src/gameStaging.ts";

// WHAT A PLAYER KEEPS, AT ITS DOOR (spark game-engine E1-1).

const AT = "2026-12-08T10:00:00.000Z";
const SAVE: GameSave = { v: 1, slug: "clean-game", rev: AT, slot: "auto-1", at: AT, playMs: 1200, screenId: "s-2", play: { walk: [{ screen: "s-1", flags: { trust: false } }, { screen: "s-2", flags: { trust: true }, via: { choice: "c1", label: "Go" } }], lineId: "l2a", future: [] } };

describe("the save's door", () => {
  it("reads what it was written from", () => {
    expect(parseGameSave(structuredClone(SAVE))).toEqual({ ok: true, value: SAVE });
    expect(parsePrefs(DEFAULT_PREFS).ok).toBe(true);
    expect(parseProfile(emptyProfile("clean-game")).ok).toBe(true);
  });
  it("refuses a newer version by that reason, and a malformed one as invalid", () => {
    const newer = parseGameSave({ ...SAVE, v: 2, extra: 1 });
    expect(newer.ok ? "" : newer.error.code).toBe("unavailable");
    expect(newer.ok ? "" : newer.error.message).toMatch(/newer version of the player \(2\)/);
    const bad = parseGameSave({ ...SAVE, slot: "25" });
    expect(bad.ok ? "" : bad.error.code).toBe("invalid");
  });
  it("names 5 auto, 3 quick and 24 hand slots", () => {
    const all = [...Array(40).keys()].flatMap((n) => [`auto-${n}`, `quick-${n}`, String(n)]).filter((s) => SAVE_SLOT_RE.test(s));
    expect(all.length).toBe(5 + 3 + 24);
  });
});

describe("the profile", () => {
  it("only grows, by union, and is the same object when nothing is new", () => {
    const a = mergeProfiles(emptyProfile("g"), { lines: ["x", "x"], screens: ["s-1"], choices: [], endings: [] });
    expect(a.lines).toEqual(["x"]);
    expect(mergeProfiles(a, { lines: ["x"], screens: [], choices: [], endings: [] })).toBe(a);
  });
  it("counts a rewritten line as unread, and a new direction as the same words but another take", () => {
    expect(seenKey("s-1", { id: "l1", text: "Go." })).not.toBe(seenKey("s-1", { id: "l1", text: "No." }));
    expect(lineHash({ text: "Go." })).not.toBe(lineHash({ text: "Go.", direction: "whispering" }));
    expect(lineHash({ text: "Go." })).toMatch(/^[0-9a-f]{14}$/);
  });
});

describe("staging resolves by place, never by path", () => {
  it("screen, then location, then none; `none` silences a location", () => {
    const hall = { music: "rain-theme", weather: "rain" as const };
    expect([musicOf({}, hall), musicOf({ staging: { music: "duel" } }, hall), musicOf({ staging: { music: "none" } }, hall), musicOf({}, undefined)]).toEqual(["rain-theme", "duel", undefined, undefined]);
    expect([weatherOf({}, hall), weatherOf({ staging: { weather: "none" } }, hall), weatherOf({}, undefined)]).toEqual(["rain", "none", "none"]);
  });
});
