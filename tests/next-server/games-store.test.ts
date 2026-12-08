import { mkdtempSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Game, Screen } from "@gt/domain/game";

import { FoundryError } from "../../lib/foundry/runStore.ts";
import { createGame, gamesRoot, listGames, mutateGame, patchScreens, readGame, writeGame } from "../../lib/games/store.ts";

// THE GAMES' STORE (spark games WP1): one folder per game under GAMES_STORE_DIR, every write through the door and
// under the game's lock, every save answered with the validator's findings. A fresh temp root per test.

beforeEach(() => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "gt-games-store-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "gravitone.sqlite");
});

const screen = (id: string, choices: Screen["choices"] = [], extra: Partial<Screen> = {}): Screen => ({
  id,
  title: `Screen ${id}`,
  happens: "",
  locationId: "hall",
  roleIds: [],
  lines: [],
  choices,
  ...extra,
});

async function refusal(p: Promise<unknown>): Promise<FoundryError> {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(FoundryError);
  return e as FoundryError;
}

describe("create, read, list", () => {
  it("creates a game at the concepts stage with absent keys omitted and both stamps equal", async () => {
    const { game, findings } = await createGame("night-train", "Night train");
    expect(game).toEqual({ slug: "night-train", title: "Night train", concepts: [], flags: [], roles: [], locations: [], screens: [], createdAt: game.createdAt, updatedAt: game.createdAt });
    expect("start" in game).toBe(false);
    expect(findings).toEqual([]);
    expect(await readGame("night-train")).toEqual(game);
  });
  it("refuses a slug that exists, and a slug that is not one", async () => {
    await createGame("night-train", "Night train");
    expect((await refusal(createGame("night-train", "Again"))).status).toBe(409);
    expect((await refusal(createGame("Night Train", "Bad"))).status).toBe(422);
  });
  it("reads an absent game as a 404", async () => {
    expect((await refusal(readGame("nobody-here"))).status).toBe(404);
  });
  it("a game.json the door refuses reads as a 422 carrying the door's sentence verbatim", async () => {
    const { game } = await createGame("broken", "Broken");
    const file = path.join(gamesRoot(), "broken", "game.json");
    await writeFile(file, JSON.stringify({ ...game, title: "" }), "utf8");
    const e = await refusal(readGame("broken"));
    expect(e.status).toBe(422);
    expect(e.message).toMatch(/^game: title: /);
  });
  it("lists readable games newest first and skips an unreadable one, saying so", async () => {
    await createGame("first", "First");
    await new Promise((r) => setTimeout(r, 5));
    await createGame("second", "Second");
    await mkdir(path.join(gamesRoot(), "junk"), { recursive: true });
    await writeFile(path.join(gamesRoot(), "junk", "game.json"), "{not json", "utf8");
    await mkdir(path.join(gamesRoot(), "empty-folder"), { recursive: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const list = await listGames();
    expect(list.map((g) => g.slug)).toEqual(["second", "first"]);
    expect(list[0]).toEqual({ slug: "second", title: "Second", screens: 0, updatedAt: list[0]?.updatedAt });
    expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([expect.stringMatching(/^\[games\] junk: /)]);
    warn.mockRestore();
  });
  it("lists nothing when the root does not exist yet", async () => {
    expect(await listGames()).toEqual([]);
  });
});

describe("a removed screen's id", () => {
  const three = async (slug: string): Promise<Game> => {
    await createGame(slug, "Three");
    return (await patchScreens(slug, [screen("s-1"), screen("s-2"), screen("s-3")])).game;
  };
  const only = (g: Game, ...ids: string[]): Game => ({ ...g, screens: g.screens.filter((s) => ids.includes(s.id)) });

  it("is retired by every write that drops the screen, and a game that lost none has no list", async () => {
    const g = await three("gone");
    expect("retired" in g).toBe(false);
    expect((await writeGame(only(g, "s-1", "s-2"))).game.retired).toEqual(["s-3"]);
    const w = await mutateGame("gone", (x) => ({ ok: true, value: only(x, "s-1") }));
    expect(w.ok && w.value.game.retired).toEqual(["s-3", "s-2"]);
    expect((await readGame("gone")).retired).toEqual(["s-3", "s-2"]);
  });
  it("is refused to a new screen on every path, a writer that forgot the list included", async () => {
    const g = await three("back");
    await writeGame(only(g, "s-1", "s-2"));
    const sentence = "game: screens: s-3 was removed from the game, and a removed screen's id is not used again";
    expect((await refusal(writeGame(g))).message).toBe(sentence);
    expect((await refusal(patchScreens("back", [screen("s-3")]))).message).toBe(sentence);
    const w = await mutateGame("back", ({ retired: _r, ...x }) => ({ ok: true, value: { ...x, screens: [...x.screens, screen("s-3")] } }));
    expect(w.ok ? "" : [w.error.code, w.error.message]).toEqual(["invalid", sentence]);
    const kept = await mutateGame("back", ({ retired: _r, ...x }) => ({ ok: true, value: x }));
    expect(kept.ok && kept.value.game.retired).toEqual(["s-3"]);
  });
});

describe("patch and write", () => {
  it("round-trips create -> patch -> write -> read, and reports the graph's findings without refusing", async () => {
    await createGame("loop", "Loop");
    const patched = await patchScreens("loop", [screen("s-1", [{ id: "c1", label: "On", to: "s-2" }]), screen("s-2")]);
    expect(patched.game.screens.map((s) => s.id)).toEqual(["s-1", "s-2"]);
    expect(patched.findings.map((f) => [f.kind, f.screenId])).toEqual([
      ["unknown-location", "s-1"],
      ["dead-end", "s-2"],
      ["unknown-location", "s-2"],
    ]);

    const replaced = await patchScreens("loop", [screen("s-3"), screen("s-1", [{ id: "c1", label: "On", to: "s-3" }])]);
    expect(replaced.game.screens.map((s) => [s.id, s.choices[0]?.to])).toEqual([["s-1", "s-3"], ["s-2", undefined], ["s-3", undefined]]);

    const before = replaced.game.updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    const whole: Game = {
      ...replaced.game,
      start: "s-1",
      locations: [{ id: "hall", name: "Hall", card: "A hall." }],
      screens: replaced.game.screens.map((s) => (s.id === "s-1" ? s : { ...s, ending: { kind: "good" as const, name: `End ${s.id}` } })),
      updatedAt: "2000-01-01T00:00:00.000Z",
    };
    const written = await writeGame(whole);
    expect(written.game.updatedAt > before).toBe(true);
    expect(written.game.createdAt).toBe(replaced.game.createdAt);
    expect(written.findings.map((f) => [f.kind, f.screenId])).toEqual([["ending-unreachable", "s-2"]]);
    expect(await readGame("loop")).toEqual(written.game);
    expect(JSON.parse(await readFile(path.join(gamesRoot(), "loop", "game.json"), "utf8"))).toEqual(written.game);
  });
  it("a concurrent double patch under the lock loses nothing", async () => {
    await createGame("race", "Race");
    await Promise.all([patchScreens("race", [screen("s-1")]), patchScreens("race", [screen("s-2")])]);
    expect((await readGame("race")).screens.map((s) => s.id).sort()).toEqual(["s-1", "s-2"]);
  });
  it("refuses a screen the door refuses with the door's sentence, and writes nothing", async () => {
    await createGame("strict", "Strict");
    const e = await refusal(patchScreens("strict", [{ ...screen("s-1"), title: "" }]));
    expect(e.status).toBe(422);
    expect(e.message).toMatch(/^game screen: title: /);
    expect((await readGame("strict")).screens).toEqual([]);
  });
  it("refuses to write or patch a game that was never created", async () => {
    const { game } = await createGame("real", "Real");
    expect((await refusal(writeGame({ ...game, slug: "ghost" }))).status).toBe(404);
    expect((await refusal(patchScreens("ghost", [screen("s-1")]))).status).toBe(404);
  });
});
