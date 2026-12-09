// AN AS-IF GAME NEVER WRITES THE REAL SAVE STORE (tiger games-making S1): the player over an audition or a revision's flip opens
// as a test wherever it opens - on the start with no walk too - the rail's "whole game" is refused on it, and its saves land in
// the test store laid over the browser's, never in the browser's own. A real game's whole play still writes the real store.
import { describe, expect, it } from "vitest";

import { ok } from "@gt/domain/errors";
import type { Game, Screen } from "@gt/domain/game";
import { asIf } from "@gt/domain/gameAsIf";
import { DEFAULT_PREFS, emptyProfile, type GameSave } from "@gt/domain/gameSave";
import type { SaveStore } from "@gt/player/state/store";

import { openingOf, storeFor, switchedTo } from "../../app/(studio)/games/[slug]/_player/sandbox.ts";

const AT = "2026-12-09T10:00:00.000Z";
const screen = (id: string, to?: string): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: [], lines: [], choices: to === undefined ? [] : [{ id: "go", label: "Go", to }], ...(to === undefined ? { ending: { kind: "good" as const, name: "End" } } : {}) });
const base: Game = { slug: "ferry", title: "Ferry", concepts: [], flags: [], roles: [], locations: [{ id: "dock", name: "Dock", card: "Wet." }], start: "s-1", screens: [screen("s-1", "s-2"), screen("s-2")], proposals: [{ id: "bp-1", from: "s-1", options: [[screen("s-1", "s-3"), screen("s-3")]] }], createdAt: AT, updatedAt: AT };
const cut = asIf(base, { proposal: "bp-1", kept: [0] });
const g = cut.ok ? cut.value : base;

/** A store that counts what reaches it. */
function counted() {
  const wrote: string[] = [];
  const store: SaveStore = {
    read: async (slug) => ok({ saves: [], profile: emptyProfile(slug), prefs: DEFAULT_PREFS, refused: [] }),
    putSaves: async (s) => (wrote.push(...s.map((x) => `save ${x.slot}`)), ok(true)),
    mergeProfile: async () => (wrote.push("profile"), ok(true)),
    putPrefs: async () => (wrote.push("prefs"), ok(true)),
  };
  return { store, wrote };
}
const save = { slot: "auto" } as unknown as GameSave;

describe("an as-if game", () => {
  it("opens as a test even on the start with no walk, and the whole game is refused it", () => {
    expect(cut.ok).toBe(true);
    expect(openingOf(base, "s-1", undefined, false)).toEqual({ whole: true, origin: undefined });
    const o = openingOf(g, "s-1", undefined, true);
    expect(o.whole).toBe(false);
    expect(o.origin).toBeDefined();
    expect(switchedTo(g, "s-1", undefined, true, true).whole).toBe(false);
    expect(switchedTo(g, "s-1", undefined, true, true).origin).toBeDefined();
    expect(switchedTo(base, "s-1", undefined, true, false)).toEqual({ whole: true, origin: undefined });
  });
  it("writes its saves and what it saw to the test store, never to the real one", async () => {
    const real = counted();
    const s = storeFor(undefined, true, () => real.store);
    await s.putSaves([save], emptyProfile("ferry"));
    await s.mergeProfile(emptyProfile("ferry"));
    expect(real.wrote).toEqual([]);
    const kept = await s.read("ferry");
    expect(kept.ok && kept.value.saves.map((x) => x.slot)).toEqual(["auto"]);
    const whole = counted();
    await storeFor(undefined, false, () => whole.store).putSaves([save]);
    expect(whole.wrote).toEqual(["save auto"]);
  });
});
