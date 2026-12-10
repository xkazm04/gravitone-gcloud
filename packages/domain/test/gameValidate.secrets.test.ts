import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { parseJsonAt } from "../src/door.ts";
import { parseGame } from "../src/game.schema.ts";
import type { Expr, Game, Screen } from "../src/game.ts";
import { commonWords, secretTokens, spokenForms, tokenIn } from "../src/gameSecretTokens.ts";
import { canHold } from "../src/gameValidate.heart.ts";
import { validateGame } from "../src/gameValidate.ts";
import { DATE, bendDate } from "./fixtures/game.date.ts";

// A SEALED SECRET IN OPEN TEXT, AN ASK NO VALUES SATISFY, A SECRET'S UNDECLARED READ (spark sphinx-gravitone-crossfire WP5).
// The falsification the brief asks for: The Night Clerk as it was authored leaks 614 and Lavelle through its screens
// (s-2's telegram fact, s-3's "Six-fourteen rings"), the fixed one yields nothing, and a dating game whose secret's words
// stand nowhere else yields nothing either.

const NIGHT_CLERK: Game = (() => {
  const raw = parseJsonAt("night-clerk", z.unknown(), readFileSync(new URL("../../../tests/fixtures/games/night-clerk/game.json", import.meta.url), "utf8"));
  if (!raw.ok) throw new Error(raw.error.message);
  const g = parseGame(raw.value);
  if (!g.ok) throw new Error(g.error.message);
  return g.value;
})();
const bend = (g: Game, id: string, f: (s: Screen) => Screen): Game => ({ ...g, screens: g.screens.map((s) => (s.id === id ? f(s) : s)) });
const leaks = (g: Game): [string | undefined, string | undefined, string][] =>
  validateGame(g)
    .filter((f) => f.kind === "secret-in-open-text")
    .map((f) => [f.screenId, f.at, f.message.split('"')[1] ?? ""]);

/** The Night Clerk as first authored (commit 909eb9a8): the room and the alias in its screens. */
const AS_AUTHORED: Game = (() => {
  let g = bend(NIGHT_CLERK, "s-2", (s) => ({ ...s, live: s.live === undefined ? undefined : { ...s.live, facts: [...s.live.facts.slice(0, 1), { text: "The telegram is addressed to Madame Lavelle." }] } }) as Screen);
  g = bend(g, "s-3", (s) => ({ ...s, title: "Six-fourteen rings", happens: `${s.happens} The lamp is over 614.` }));
  return bend(g, "s-5", (s) => ({ ...s, title: "Room 614" }));
})();

describe("a secret's distinctive tokens", () => {
  it("its numbers and the names that open no sentence, less honorifics and the cast's own names", () => {
    const common = commonWords(["Mireille Dufresne", "The front desk"]);
    expect(secretTokens("The heiress Claire Vasseur is in room 614, registered as Madame Lavelle.", common)).toEqual([
      { kind: "number", text: "614" },
      { kind: "name", text: "Claire" },
      { kind: "name", text: "Vasseur" },
      { kind: "name", text: "Lavelle" },
    ]);
    expect(secretTokens("Mireille owes Dufresne's cousin 3,000 francs and 7 favours.", common)).toEqual([{ kind: "number", text: "3000" }]);
    expect(secretTokens("She hid it. Lavelle is the alias: Room 9.", common)).toEqual([]);
  });
  it("a number is found as digits or spoken, never inside a longer number", () => {
    expect(spokenForms(614)).toEqual(["six hundred and fourteen", "six hundred fourteen", "six fourteen"]);
    expect(spokenForms(1926)).toContain("nineteen twenty six");
    expect(spokenForms(604)).toContain("six oh four");
    expect(spokenForms(3000)).toEqual(["three thousand"]);
    const n = { kind: "number", text: "614" } as const;
    for (const t of ["Six-fourteen rings", "room six hundred and fourteen", "No. 614.", "614's lamp"]) expect(tokenIn(n, t)).toBe(true);
    for (const t of ["room 6140", "1614", "six-fourteenth", "sixty fourteen"]) expect(tokenIn(n, t)).toBe(false);
  });
  it("a name is found whole, any case, possessive included", () => {
    const n = { kind: "name", text: "Lavelle" } as const;
    expect(["for LAVELLE", "Lavelle's wire"].map((t) => tokenIn(n, t))).toEqual([true, true]);
    expect(["Lavellet", "Villavelle"].map((t) => tokenIn(n, t))).toEqual([false, false]);
  });
});

describe("secret-in-open-text", () => {
  it("The Night Clerk as authored: 614 and Lavelle where the screens carry them", () => {
    expect(leaks(AS_AUTHORED)).toEqual([
      ["s-2", "live.facts[1].text", "Lavelle"],
      ["s-3", "title", "614"],
      ["s-3", "happens", "614"],
      ["s-5", "title", "614"],
    ]);
  });
  it("The Night Clerk as fixed, and a dating game whose secret's words stand nowhere else: nothing at all", () => {
    expect(validateGame(NIGHT_CLERK)).toEqual([]);
    const sealed: Game = { ...DATE, roles: DATE.roles.map((r) => ({ ...r, heart: r.heart === undefined ? undefined : { ...r.heart, secrets: [{ text: "Ada keeps 40 letters from Theo Marsh.", secret: true as const, revealWhen: { flag: "heart-ada-interest", op: "gt" as const, value: 3 } }] } }) as Game["roles"][number]) };
    expect(validateGame(sealed)).toEqual([]);
    // The same secret, its words now in the world's tone, a choice, and spoken on s-2: one finding per token and place.
    const told = bendDate("s-2", (s) => ({ ...s, lines: [{ id: "l9", roleId: "ada", text: "Forty letters, all from theo.", takes: [] }] }), { ...sealed, world: { tone: "Rain, and Theo's letters.", limits: ["Nothing sexual."] } });
    expect(leaks(told)).toEqual([
      [undefined, "world.tone", "Theo"],
      ["s-2", "lines[l9].text", "40"],
      ["s-2", "lines[l9].text", "Theo"],
    ]);
  });
  it("a name the premise gives the player is still reported: the author decides", () => {
    const g: Game = { ...NIGHT_CLERK, roles: NIGHT_CLERK.roles.map((r) => (r.heart === undefined ? r : { ...r, heart: { ...r.heart, secrets: [{ ...r.heart.secrets[0], text: "The heiress Claire Vasseur is upstairs.", secret: true as const }] } })) };
    expect(new Set(leaks(g).map(([, , t]) => t))).toEqual(new Set(["Claire", "Vasseur"]));
  });
  it("a fact not marked secret is no secret, and a live fact marked secret is sealed text, not a place", () => {
    const plain: Game = { ...AS_AUTHORED, roles: AS_AUTHORED.roles.map((r) => (r.heart === undefined ? r : { ...r, heart: { ...r.heart, secrets: r.heart.secrets.map(({ secret: _s, ...f }) => f) } })) };
    expect(leaks(plain)).toEqual([]);
    const sealedFact = bend(AS_AUTHORED, "s-2", (s) => ({ ...s, live: s.live === undefined ? undefined : { ...s.live, facts: s.live.facts.map((f, i) => (i === 1 ? { ...f, secret: true as const } : f)) } }) as Screen);
    expect(leaks(sealedFact).map(([id]) => id)).toEqual(["s-3", "s-3", "s-5"]);
  });
});

describe("ask-unreachable", () => {
  const ask = (yes: NonNullable<Screen["ask"]>["yes"]): Game => bendDate("s-4", (s) => ({ ...s, ask: { roleId: "ada", yes } }));
  it("a yes past the flag's bounds, in any composition, and only then", () => {
    expect(validateGame(ask({ flag: "heart-ada-interest", op: "gt", value: 6 })).map((f) => [f.kind, f.screenId])).toEqual([["ask-unreachable", "s-4"]]);
    expect(validateGame(ask({ all: [{ flag: "heart-ada-interest", op: "gt", value: 3 }, { not: { flag: "heart-ada-interest", op: "gt", value: 2 } }] })).map((f) => f.kind)).toEqual(["ask-unreachable"]);
    expect(validateGame(ask({ any: [{ flag: "heart-ada-interest", op: "lt", value: 0 }, { flag: "heart-ada-comfort", op: "eq", value: 6 }] }))).toEqual([]);
    expect(validateGame(ask({ flag: "heart-ada-interest", op: "gt", value: 5 }))).toEqual([]);
  });
  it("an undeclared flag or a value of another type is not told (another kind says it)", () => {
    expect(canHold({ flag: "nope", op: "gt", value: 1 }, DATE.flags)).toBeUndefined();
    expect(canHold({ flag: "heart-ada-interest", op: "eq", value: "high" }, DATE.flags)).toBeUndefined();
    expect(canHold({ flag: "heart-ada-interest", op: "eq", value: 6 }, DATE.flags)).toBe(true);
  });
  it("The Night Clerk's ask, loyalty > 5 on a 0..5 flag, is one", () => {
    const g = bend(NIGHT_CLERK, "s-4", (s) => ({ ...s, ask: { roleId: "mireille", yes: { flag: "heart-mireille-loyalty", op: "gt", value: 5 } } }));
    expect(validateGame(g).map((f) => f.kind)).toEqual(["ask-unreachable"]);
  });
});

describe("a heart secret's revealWhen is a read", () => {
  it("an undeclared flag is flag-undeclared, a value outside the domain flag-out-of-domain", () => {
    const withSecret = (revealWhen: Expr): Game => ({
      ...DATE,
      roles: DATE.roles.map((r) => (r.heart === undefined ? r : { ...r, heart: { ...r.heart, secrets: [{ text: "She sings.", secret: true as const, revealWhen }] } })),
    });
    expect(validateGame(withSecret({ flag: "heart-ada-trust", op: "gt", value: 2 })).map((f) => [f.kind, f.at])).toEqual([["flag-undeclared", "heart-ada-trust"]]);
    expect(validateGame(withSecret({ flag: "heart-ada-interest", op: "eq", value: true })).map((f) => f.kind)).toEqual(["flag-out-of-domain"]);
    expect(validateGame(withSecret({ flag: "heart-ada-interest", op: "gt", value: 2 }))).toEqual([]);
  });
});
