// A NEW GAME AND ITS CONCEPT PICK (spark games S2 WP6b): the Server Actions of /games/new over a temp games root, with
// the session stubbed. The create answers the store's own sentence verbatim (a slug that exists, a slug outside the
// alphabet, a title the door refuses); the pick marks one concept and no other, and refuses a concept the game does
// not hold. The form's slug suggestion stays inside the store's alphabet. Nothing opens foundry-out.
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-new-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
});

vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => ({ kind: "firebase", uid: "u-7", authTime: 0, exp: 0 }) }));

import { GAME_SLUG_RE } from "@gt/domain/game.schema";

import { createGameAction, pickConceptAction } from "../../app/(studio)/games/new/actions.ts";
import { gameSlugOf } from "../../app/(studio)/games/new/slug.ts";
import { readGame, writeGame } from "../../lib/games/store.ts";

const refusal = (r: { ok: boolean; error?: { error: string } }): string | undefined => (r.ok ? undefined : r.error?.error);

describe("create", () => {
  it("makes the folder at the concepts stage, and refuses the same slug again in the store's words", async () => {
    const r = await createGameAction({ slug: "salt-ferry", title: "  Salt Ferry  " });
    expect(r).toEqual({ ok: true, value: { slug: "salt-ferry" } });
    const g = await readGame("salt-ferry");
    expect(g.title).toBe("Salt Ferry");
    expect(g.concepts).toEqual([]);
    expect(refusal(await createGameAction({ slug: "salt-ferry", title: "Again" }))).toBe("The game `salt-ferry` already exists.");
  });

  it("refuses a slug outside the alphabet verbatim", async () => {
    expect(refusal(await createGameAction({ slug: "Salt Ferry", title: "Salt Ferry" }))).toBe("`Salt Ferry` is not a game slug.");
  });

  it("refuses a title the door refuses, with the door's sentence", async () => {
    const r = await createGameAction({ slug: "long-title", title: "x".repeat(61) });
    expect(r.ok).toBe(false);
    expect(refusal(r)).toMatch(/title/);
  });
});

describe("pick", () => {
  beforeAll(async () => {
    await createGameAction({ slug: "three-ways", title: "Three Ways" });
    const g = await readGame("three-ways");
    const c = (id: string) => ({ id, title: `Concept ${id}`, premise: "A premise.", look: "Ink.", roles: [{ name: "Ada", card: "A tall woman." }] });
    await writeGame({ ...g, concepts: [c("c-1"), c("c-2"), c("c-3")] });
  });

  it("marks the one concept picked and no other", async () => {
    expect(await pickConceptAction({ slug: "three-ways", conceptId: "c-2" })).toEqual({ ok: true, value: { slug: "three-ways" } });
    const g = await readGame("three-ways");
    expect(g.concepts.map((c) => c.picked === true)).toEqual([false, true, false]);
  });

  it("refuses a concept the game does not hold", async () => {
    expect(refusal(await pickConceptAction({ slug: "three-ways", conceptId: "c-9" }))).toBe("three-ways has no concept c-9");
  });
});

describe("the slug a title suggests", () => {
  it("stays inside the store's alphabet", () => {
    for (const t of ["The Lantern Quarter", "  Ça va? Été 1930 — part 2 ", "a".repeat(90)]) expect(gameSlugOf(t)).toMatch(GAME_SLUG_RE);
    expect(gameSlugOf("The Lantern Quarter")).toBe("the-lantern-quarter");
  });
});
