// THE LOOK DEPARTMENT'S MENUS (app/(studio)/games/[slug]/_look/menus): which stands on the monitor, what the owner's words carry,
// and a pick that does not undo the look beside it.
import { describe, expect, it } from "vitest";

import { ok } from "@gt/domain/errors";
import { pickHudIn, pickShellIn } from "@gt/domain/gameLookActs";

import { lookAfter, shownShells } from "../../app/(studio)/games/[slug]/_look/overlay.ts";
import { menuOnAir, menuSource, menusOf, onMonitor, PLAIN_MENU, roundsOf, sayRoom, sayWith } from "../../app/(studio)/games/[slug]/_look/menus/source.ts";
import { fixtureGames } from "../../app/(studio)/games/_port/fixture.ts";
import type { RoomShells } from "../../app/(studio)/games/_port/types.ts";

const held = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `shell-${n}`, name: `Menu ${n}`, idea: `Idea ${n}`, origin: "agent" as const, round: n <= 3 ? 1 : 2 }));
const SHELLS: RoomShells = { held };
const room = async () => {
  const v = await fixtureGames.room("the-tide-clock");
  if (v === undefined) throw new Error("the fixture game is gone");
  return v;
};

describe("the bank", () => {
  const all = menusOf(SHELLS);
  it("has the engine's plain menus as channel 0 and the rest as the game holds them", () => {
    expect(all.map((m) => m.n)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(all[0]).toMatchObject({ id: null });
    expect(roundsOf(all).map((r) => [r.round, r.menus.length])).toEqual([[1, 3], [2, 3]]);
  });
  it("shows the press, else the pick, else the newest round's first, else the plain ones", () => {
    expect(menuOnAir(all, "shell-2", "shell-5").id).toBe("shell-2");
    expect(menuOnAir(all, null, "shell-5").id).toBeNull();
    expect(menuOnAir(all, undefined, "shell-5").id).toBe("shell-5");
    expect(menuOnAir(all, undefined, undefined).id).toBe("shell-4");
    expect(menuOnAir(all, "gone", "gone-too").id).toBe("shell-4");
    expect(menuOnAir([PLAIN_MENU], undefined, undefined)).toBe(PLAIN_MENU);
  });
});

describe("the owner's words", () => {
  const second = menusOf(SHELLS)[2] ?? PLAIN_MENU;
  it("carry the menus on the monitor, by id, with the page and the target", () => {
    expect(sayWith("the second, but darker", onMonitor(second, "load", "phone"))).toBe('the second, but darker\n[on the monitor: menus 2 "Menu 2" (shell-2), load page, phone]');
    expect(sayWith("a new ending", undefined)).toBe("a new ending");
  });
  it("leave room for what they carry inside the door's budget", () => {
    const on = onMonitor(second, "load", "phone");
    expect(sayWith("x".repeat(sayRoom(2000, on)), on)).toHaveLength(2000);
  });
});

describe("a pick", () => {
  it("arms a menu, and null goes back to the plain ones", async () => {
    const v = await room();
    const armed = lookAfter(v.game, v.look, SHELLS, (g, l) => pickShellIn(g, l, "shell-2"));
    if (!armed.ok) throw new Error(armed.error.message);
    expect(armed.value.shells).toEqual({ held, picked: "shell-2" });
    const back = lookAfter(v.game, armed.value.look, armed.value.shells, (g, l) => pickShellIn(g, l, null));
    expect(back.ok && back.value.shells).toEqual({ held });
  });
  it("of a HUD keeps the menus that are armed, and the reverse", async () => {
    const v = await room();
    const hud = v.look.hud[0]?.id ?? "";
    const one = lookAfter(v.game, v.look, { held, picked: "shell-3" }, (g, l) => pickHudIn(g, l, hud));
    if (!one.ok) throw new Error(one.error.message);
    expect(one.value).toMatchObject({ look: { pickedHud: hud }, shells: { picked: "shell-3" } });
    const two = lookAfter(v.game, one.value.look, one.value.shells, (g, l) => pickShellIn(g, l, "shell-1"));
    expect(two.ok && two.value).toMatchObject({ look: { pickedHud: hud }, shells: { picked: "shell-1" } });
  });
  it("is shown until the game is read again", async () => {
    const v = await room();
    const same = lookAfter(v.game, v.look, SHELLS, (g) => ok(g));
    if (!same.ok) throw new Error(same.error.message);
    const o = { at: "t1", ...same.value, shells: { held, picked: "shell-1" } };
    expect(shownShells(SHELLS, "t1", o).picked).toBe("shell-1");
    expect(shownShells(SHELLS, "t2", o)).toBe(SHELLS);
  });
});

it("a game with no screen yet still has a story to draw its menus from", async () => {
  const v = await room();
  const bare = menuSource({ ...v, screens: [], game: { ...v.game, screens: [] } }, v.look);
  expect(bare.game.screens.length).toBeGreaterThan(0);
  expect(bare.game.screens.some((s) => s.id === bare.game.start)).toBe(true);
});
