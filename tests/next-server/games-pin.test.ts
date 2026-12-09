// A PIN FROM PLAY (tiger C1) over temp stores with the session stubbed: the owner's say carries the walk to the spot and the
// agent's inbox hands it on; the walk played again ends where the owner stood with the flags they held; the walk is kept as a
// pin that fails until the story is fixed and passes after; a walk through a failed check is kept with its failed roll (it was
// refused before); a walk no player can go files the say with the screen alone and keeps nothing. Nothing opens foundry-out.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-pin-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_PRODUCE_SIDE"] = "real";
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  return dir;
});
const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const AGENT = { kind: "cli-token", uid: "token:t-1", tokenId: "t-1", name: "game-agent", scope: "act" };
const who = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Choice, Game, Screen } from "@gt/domain/game";
import { playPicks } from "@gt/domain/gameExplore";
import { hereOf } from "@gt/domain/gamePlay";
import { playTest } from "@gt/domain/gameWalk";

import { keepWalkAtAction, pinAction } from "../../app/(studio)/games/[slug]/_actions/pin.ts";
import { keepWalkAction } from "../../app/(studio)/games/[slug]/_actions/staging.ts";
import { gameInbox } from "../../lib/games/relay.ts";
import { readGame } from "../../lib/games/store.ts";
import { closeKernel, kernel } from "../../lib/kernelStore.ts";

const AT = "2026-12-09T10:00:00.000Z";
const screen = (id: string, extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: "x", locationId: "room", roleIds: [], lines: [], choices: [], ...extra });
const OPEN = [{ flag: "opened", op: "set", value: true }] as const;

/** The letter opened at s-1 can be steamed open again at s-2 - before the fix. A climb at s-1 can fail onto s-4. */
function letter(fixed: boolean): Game {
  const steam: Choice = { id: "steam", label: "Steam it", to: "s-3", sets: [...OPEN], ...(fixed ? { when: { flag: "opened", op: "eq", value: false } } : {}) };
  return {
    slug: "letter",
    title: "Letter",
    concepts: [],
    start: "s-1",
    flags: [{ name: "opened", type: "bool", initial: false }],
    roles: [],
    locations: [{ id: "room", name: "Room", card: "A room." }],
    mechanics: { checks: { dice: "2d6", odds: "words", bands: [{ upTo: 0.5, word: "risky" }, { upTo: 1, word: "likely" }] } },
    screens: [
      screen("s-1", {
        choices: [
          { id: "open", label: "Open it", to: "s-2", sets: [...OPEN] },
          { id: "keep", label: "Keep it", to: "s-2" },
          { id: "climb", label: "Climb", to: "s-2", check: { target: 7, fail: { to: "s-4" } } },
        ],
      }),
      screen("s-2", { choices: [steam, { id: "sealed", label: "Leave it", to: "s-3" }] }),
      screen("s-3", { ending: { kind: "good", name: "Read" } }),
      screen("s-4", { choices: [{ id: "again", label: "Again", to: "s-3" }] }),
    ],
    createdAt: AT,
    updatedAt: AT,
  };
}
function seed(g: Game): void {
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}
const wire = (r: { ok: boolean; error?: { code: string; error: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);
const store = () => {
  const k = kernel();
  if (!k.ok) throw k.error;
  return k.value.store;
};

beforeEach(() => {
  who.current = OWNER;
  rmSync(path.join(ROOT, "games"), { recursive: true, force: true });
  seed(letter(false));
});
afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("a pin from play", () => {
  it("says with the walk, the inbox hands it on, and the walk ends where the owner stood with their flags", async () => {
    const walk = { picks: ["open"], choiceId: "steam" };
    const r = await pinAction({ slug: "letter", text: "steamed open twice", focus: "s-2", walk });
    expect(r.ok && r.value).toMatchObject({ say: { focus: "s-2", walk }, kept: "walk-1" });
    const inbox = await gameInbox(store(), { slug: "letter" });
    const said = inbox.ok ? inbox.value.says.at(-1) : undefined;
    expect(said?.walk).toEqual(walk);
    const again = said?.walk === undefined ? undefined : playPicks(await readGame("letter"), said.walk.picks, said.focus, said.walk.fails);
    expect(again && hereOf(again.walk)).toMatchObject({ screen: "s-2", flags: { opened: true } });
  });

  it("is kept as a walk that fails until the story is fixed, then passes", async () => {
    await pinAction({ slug: "letter", text: "steamed open twice", focus: "s-2", walk: { picks: ["open"], choiceId: "steam" } });
    const kept = (await readGame("letter")).tests?.[0];
    expect(kept).toEqual({ id: "walk-1", name: "pin s-2 · steam", picks: ["open"], expect: { screen: "s-2", closed: ["steam"] }, note: "steamed open twice" });
    if (kept === undefined) throw new Error("no pin kept");
    expect(playTest(await readGame("letter"), kept)).toMatchObject({ pass: false, faults: [{ kind: "offered", choice: "steam" }] });
    expect(playTest(letter(true), kept)).toMatchObject({ pass: true, faults: [] });
    const twice = await pinAction({ slug: "letter", text: "steamed open twice", focus: "s-2", walk: { picks: ["open"], choiceId: "steam" } });
    expect(twice.ok && twice.value.keepRefused).toMatch(/keeps this walk already: pin s-2 · steam/);
  });

  it("carries the screen alone and keeps nothing when the walk does not reach it", async () => {
    const r = await pinAction({ slug: "letter", text: "wrong here", focus: "s-4", walk: { picks: ["open"] } });
    expect(r.ok && r.value.say.walk).toBeUndefined();
    expect(r.ok && r.value.kept).toBeUndefined();
    expect((await readGame("letter")).tests).toBeUndefined();
  });

  it("is the owner's: an act-scope token is refused", async () => {
    who.current = AGENT;
    expect(wire(await pinAction({ slug: "letter", text: "x", focus: "s-2", walk: { picks: ["open"] } }))).toMatch(/^refused: a pin is the owner's/);
  });
});

describe("a walk through a failed check", () => {
  it("is kept with its failed roll, where the walk without it is refused as ending elsewhere", async () => {
    expect(wire(await keepWalkAction({ slug: "letter", name: "fell", picks: ["climb", "again"], screenId: "s-3" }))).toMatch(/^refused: played from the start, these picks end on s-2/);
    expect(wire(await keepWalkAtAction({ slug: "letter", name: "fell", picks: ["climb", "again"], fails: [0], screenId: "s-3" }))).toBe("accepted");
    expect((await readGame("letter")).tests).toEqual([{ id: "walk-1", name: "fell", picks: ["climb", "again"], fails: [0], expect: { screen: "s-3" } }]);
  });
});
