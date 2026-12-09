// THE GAME'S LOOK, SAVED (spark games S3 WP-L1): the owner's look acts over a temp games root - each through the store's
// compare-and-swap, refused on a read-only game and on a dangling pick, a kept tweak keeping its parent intact - the
// Server Actions' round-trip with the session stubbed, the desk reading `source: "game"` once a look is written, and
// the fixture side's picks held in memory. Nothing opens foundry-out.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-look-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  return dir;
});
const who = vi.hoisted(() => ({ current: { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 } as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game } from "@gt/domain/game";
import type { HudStyle, ShellStyle } from "@gt/domain/gameLook";
import { parseKnowhowGame } from "@gt/domain/knowhow.game.schema";

import { dropHudAction, pickArtAction, pickHudAction, pickShellAction, readShellAction, saveTweakAction } from "../../app/(studio)/games/[slug]/_actions/acts.ts";
import { fixtureGames, fixtureMutate } from "../../app/(studio)/games/_port/fixture.ts";
import { FIXTURE_LOOKS } from "../../app/(studio)/games/_port/fixtureLook.ts";
import { shownLook } from "../../app/(studio)/games/_port/look.ts";
import { realGames } from "../../app/(studio)/games/_port/real.ts";
import { dropHud, lookActsOn, pickArt, pickHud, pickShell, saveTweak } from "../../lib/games/look.ts";
import { readGame } from "../../lib/games/store.ts";
import { knowhowGameOf, readOnlyGameOf } from "../../lib/knowhow/games.ts";

const AT = "2026-11-22T10:00:00.000Z";
const SHOWN = { shown: (g: Game) => shownLook(g).look };
const PLACARD = FIXTURE_LOOKS["lantern-quarter"]?.hud[1] as HudStyle;

function game(slug: string, extra: Partial<Game> = {}): Game {
  return {
    slug,
    title: "The Lantern Quarter",
    concepts: [{ id: "c-1", title: "Lanterns", premise: "A night market.", look: "Gouache at night.", roles: [{ name: "Mara", card: "Mara" }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [],
    locations: [{ id: "dock", name: "Dock", card: "A wet dock" }],
    screens: [{ id: "s-1", title: "Dock", happens: "Rain.", locationId: "dock", roleIds: [], lines: [], choices: [], ending: { kind: "good", name: "Dawn" } }],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
}

function seed(g: Game): void {
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

const refusal = (r: { ok: boolean; error?: { error: string; code: string } }): string => (r.ok ? "accepted" : `${r.error?.code ?? ""}: ${r.error?.error ?? ""}`);

beforeAll(() => mkdirSync(path.join(ROOT, "games"), { recursive: true }));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

describe("the store's look acts", () => {
  it("the first pick writes down the look the room showed, and the desk then reads source: game", async () => {
    seed(game("lantern-quarter"));
    const before = await realGames.room("lantern-quarter");
    expect(before?.look.source).toBe("fixture");
    const r = await pickHud("lantern-quarter", PLACARD.id, { ...SHOWN, expectUpdatedAt: AT });
    if (!r.ok) throw r.error;
    expect(r.value.game.look?.pickedHud).toBe(PLACARD.id);
    expect(r.value.game.look?.hud?.map((h) => h.id)).toEqual(["hud-brass-ledger", "hud-rain-placard", "hud-clean-cinema"]);
    const after = await realGames.room("lantern-quarter");
    expect(after?.look).toMatchObject({ source: "game", pickedHud: PLACARD.id });
    expect(after?.look.art[0]?.id).toBe("art-own");
    // written down, the stand-ins stay stand-ins: each still tagged on the desk; the game's own look is the agent's
    expect(r.value.game.look?.hud?.map((h) => h.origin)).toEqual(["stand-in", "stand-in", "stand-in"]);
    expect(r.value.game.look?.art?.map((a) => [a.id, a.origin])).toEqual([["art-own", "agent"], ["art-woodcut-broadside", "stand-in"], ["art-gaslit-oil", "stand-in"]]);
    expect(after?.look.standIn).toEqual({ hud: ["hud-brass-ledger", "hud-rain-placard", "hud-clean-cinema"], art: ["art-woodcut-broadside", "art-gaslit-oil"] });
    expect(before?.look.standIn).toEqual(after?.look.standIn);
  });

  it("refuses a stale stamp, a dangling pick and a dangling tweak parent, writing nothing", async () => {
    const g = await readGame("lantern-quarter");
    const stale = await pickArt("lantern-quarter", "art-own", { ...SHOWN, expectUpdatedAt: AT });
    expect(stale).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await pickHud("lantern-quarter", "hud-gone", SHOWN)).toMatchObject({ ok: false, error: { code: "not-found", message: "lantern-quarter has no HUD style hud-gone" } });
    expect(await pickArt("lantern-quarter", "art-gone", SHOWN)).toMatchObject({ ok: false, error: { code: "not-found" } });
    expect(await saveTweak("lantern-quarter", "hud-gone", PLACARD, SHOWN)).toMatchObject({ ok: false, error: { code: "not-found" } });
    expect(await saveTweak("lantern-quarter", PLACARD.id, { ...PLACARD, scale: { ...PLACARD.scale, subtitle: 9 } }, SHOWN)).toMatchObject({ ok: false, error: { code: "invalid" } });
    expect((await readGame("lantern-quarter")).updatedAt).toBe(g.updatedAt);
  });

  it("a kept tweak is a new tuned HUD, picked; the proposal stays as the agent made it; only the tuned one drops", async () => {
    const g = await readGame("lantern-quarter");
    const t = await saveTweak("lantern-quarter", PLACARD.id, { ...PLACARD, scale: { ...PLACARD.scale, subtitle: 4.4 } }, { ...SHOWN, expectUpdatedAt: g.updatedAt });
    if (!t.ok) throw t.error;
    expect(t.value.id).toBe("hud-rain-placard-tuned");
    const held = await readGame("lantern-quarter");
    expect(held.look?.hud?.map((h) => h.name)).toEqual(["Brass ledger", "Rain-soaked placard", "Clean cinema", "Rain-soaked placard · tuned"]);
    expect(held.look?.hud?.[1]).toEqual(PLACARD);
    expect(held.look?.hud?.[3]).toMatchObject({ parent: PLACARD.id, origin: "owner", scale: { subtitle: 4.4 } });
    expect((await realGames.room("lantern-quarter"))?.look.standIn.hud).not.toContain("hud-rain-placard-tuned");
    expect(held.look?.pickedHud).toBe("hud-rain-placard-tuned");
    expect(await dropHud("lantern-quarter", PLACARD.id, SHOWN)).toMatchObject({ ok: false, error: { code: "refused" } });
    const d = await dropHud("lantern-quarter", "hud-rain-placard-tuned", SHOWN);
    expect(d.ok && d.value.game.look).toMatchObject({ pickedHud: PLACARD.id });
    expect(d.ok && d.value.game.look?.hud?.length).toBe(3);
  });

  it("a read-only game refuses every look act in the store's words", async () => {
    seed(game("lantern-foreign", { readOnly: { owner: "dev-7f3a", ownerName: "studio-pc", at: AT } }));
    const words = "lantern-foreign is read-only here: the device dev-7f3a owns it";
    for (const r of [await pickHud("lantern-foreign", PLACARD.id, SHOWN), await pickArt("lantern-foreign", "art-own", SHOWN), await saveTweak("lantern-foreign", PLACARD.id, PLACARD, SHOWN), await dropHud("lantern-foreign", "x", SHOWN)])
      expect(r).toMatchObject({ ok: false, error: { code: "refused", message: words } });
  });
});

describe("the look's Server Actions", () => {
  it("round-trip: pick, keep a tweak (its id answered), drop it; a stale stamp and a read-only game refuse verbatim", async () => {
    seed(game("ferry-look"));
    const p = await pickHudAction({ slug: "ferry-look", id: null, expectUpdatedAt: AT });
    expect(refusal(p)).toBe("accepted");
    const at1 = p.ok ? p.value.updatedAt : "";
    expect(refusal(await pickArtAction({ slug: "ferry-look", id: "art-own", expectUpdatedAt: AT }))).toMatch(/^conflict: ferry-look changed at /);
    const lq = FIXTURE_LOOKS["lantern-quarter"];
    // ferry-look has no fixture stand-ins: its shown look is its own art style only
    const k = await saveTweakAction({ slug: "ferry-look", parentId: "hud-none", hud: PLACARD, expectUpdatedAt: at1 });
    expect(refusal(k)).toBe("not-found: ferry-look has no HUD style hud-none");
    const a = await pickArtAction({ slug: "ferry-look", id: "art-own", expectUpdatedAt: at1 });
    expect(refusal(a)).toBe("accepted");
    expect((await readGame("ferry-look")).look).toMatchObject({ pickedArt: "art-own", art: [{ id: "art-own", name: "Lanterns" }] });

    const lqAt = (await readGame("lantern-quarter")).updatedAt;
    const kept = await saveTweakAction({ slug: "lantern-quarter", parentId: "hud-clean-cinema", hud: { ...(lq?.hud[2] as HudStyle), panel: { shape: "box", position: "top", width: 0.5 } }, expectUpdatedAt: lqAt });
    expect(kept.ok && kept.value.id).toBe("hud-clean-cinema-tuned");
    const dropped = await dropHudAction({ slug: "lantern-quarter", id: "hud-clean-cinema-tuned", expectUpdatedAt: kept.ok ? kept.value.updatedAt : "" });
    expect(refusal(dropped)).toBe("accepted");
    expect(refusal(await pickHudAction({ slug: "lantern-foreign", id: PLACARD.id }))).toBe("refused: lantern-foreign is read-only here: the device dev-7f3a owns it");
    expect(refusal(await saveTweakAction({ slug: "lantern-quarter", parentId: PLACARD.id, hud: { ...PLACARD, colors: { ...PLACARD.colors, accent: "teal" } } }))).toMatch(/^invalid: action games keep HUD tweak: hud\.colors\.accent: /);
  });
});

describe("a game's shells", () => {
  const css = (n: number): string => `.item{opacity:.${n}}`;
  const shells: readonly ShellStyle[] = [1, 2].map((n) => ({ id: `shell-${n}`, name: `Shell ${n}`, origin: "agent", idea: `Idea ${n}.`, css: css(n), round: 1 }));

  it("the room lists them without a stylesheet, anywhere in it; one read answers one", async () => {
    seed(game("menus", { look: { hud: [PLACARD], shell: shells, pickedShell: "shell-2" } }));
    const v = await realGames.room("menus");
    expect(v?.shells).toEqual({ held: shells.map(({ css: _css, ...s }) => s), picked: "shell-2" });
    expect(JSON.stringify(v)).not.toContain("opacity");
    expect(v?.findings).toEqual([]);
    expect(await realGames.shell("menus", "shell-1")).toEqual(shells[0]);
    expect(await realGames.shell("menus", "shell-9")).toBeUndefined();
    expect(await realGames.shell("nobody-here", "shell-1")).toBeUndefined();
    expect(await readShellAction({ slug: "menus", id: "shell-2" })).toEqual({ ok: true, value: shells[1] });
    expect(refusal(await readShellAction({ slug: "menus", id: "shell-9" }))).toBe("not-found: menus has no shell shell-9");
  });

  it("the owner picks one or none, against the stamp read; an agent's token, a dangling id and a read-only game are refused", async () => {
    seed(game("menus", { look: { hud: [PLACARD], shell: shells } }));
    const p = await pickShellAction({ slug: "menus", id: "shell-1", expectUpdatedAt: AT });
    expect(refusal(p)).toBe("accepted");
    expect((await readGame("menus")).look).toEqual({ hud: [PLACARD], shell: shells, pickedShell: "shell-1" });
    expect(refusal(await pickShellAction({ slug: "menus", id: "shell-2", expectUpdatedAt: AT }))).toMatch(/^conflict: menus changed at /);
    expect(refusal(await pickShellAction({ slug: "menus", id: "shell-9" }))).toBe("not-found: menus has no shell shell-9");
    const owner = who.current;
    who.current = { kind: "cli-token", name: "game-agent", scope: "act" };
    const agent = await pickShellAction({ slug: "menus", id: "shell-2" });
    who.current = owner;
    expect(refusal(agent)).toBe("refused: a game's shell is picked by its owner, never by an agent");
    expect((await readGame("menus")).look?.pickedShell).toBe("shell-1");
    expect(refusal(await pickShellAction({ slug: "menus", id: null }))).toBe("accepted");
    expect((await readGame("menus")).look).toEqual({ hud: [PLACARD], shell: shells });
    expect(await pickShell("lantern-foreign", null, SHOWN)).toMatchObject({ ok: false, error: { code: "refused" } });
  });

  it("cross to another device whole, through both doors", () => {
    const g = game("menus-away", { look: { shell: shells, pickedShell: "shell-2" } });
    const k = parseKnowhowGame(knowhowGameOf(g, "dev:studio-pc", "studio-pc"));
    if (!k.ok) throw k.error;
    expect(readOnlyGameOf(k.value).look).toEqual(g.look);
  });

  it("a stand-in look holds none, and a first HUD pick keeps the ones the game holds", async () => {
    expect(shownLook(game("lantern-quarter")).look.shell).toBeUndefined();
    seed(game("the-tide-clock", { look: { shell: shells, pickedShell: "shell-1" } }));
    const r = await pickHud("the-tide-clock", "hud-logbook", SHOWN);
    expect(r.ok && r.value.game.look).toMatchObject({ pickedHud: "hud-logbook", shell: shells, pickedShell: "shell-1" });
  });
});

describe("the fixture side", () => {
  it("holds the picks in memory through the same acts, and the desk reads source: game", async () => {
    const acts = lookActsOn(fixtureMutate);
    const v0 = await fixtureGames.room("the-tide-clock");
    if (v0 === undefined) throw new Error("the fixture game is gone");
    expect(v0.look.source).toBe("fixture");
    const r = await acts.pickHud("the-tide-clock", "hud-lamp-beam", { ...SHOWN, expectUpdatedAt: v0.game.updatedAt });
    if (!r.ok) throw r.error;
    const v1 = await fixtureGames.room("the-tide-clock");
    expect(v1?.look).toMatchObject({ source: "game", pickedHud: "hud-lamp-beam" });
    expect(v1?.game.updatedAt).toBe(r.value.game.updatedAt);
    expect(await acts.pickHud("the-tide-clock", "hud-logbook", { ...SHOWN, expectUpdatedAt: v0.game.updatedAt })).toMatchObject({ ok: false, error: { code: "conflict" } });
  });
});
