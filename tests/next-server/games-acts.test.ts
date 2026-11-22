import { mkdtempSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { beforeEach, describe, expect, it } from "vitest";

import type { Game, Screen } from "@gt/domain/game";

import { castRole, dropBranch, editLine, keepBranch, pickConcept, pickVariant, setActiveTake } from "../../lib/games/acts.ts";
import { artChunks } from "../../lib/games/chunks.ts";
import { gamesRoot, mutateGame, readGame } from "../../lib/games/store.ts";
import { takeIsStale } from "../../lib/games/takes.ts";
import { billedChars } from "../../lib/producers/gameLines.ts";

// THE OWNER'S ACTS (spark games S2 WP4): one read-modify-write under the game's lock with a compare-and-swap on
// updatedAt, every act through the door and answered with findings, every act refused on a read-only game and on an id
// the game does not hold. A fresh temp root per test; nothing opens foundry-out.

beforeEach(() => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "gt-games-acts-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "gravitone.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
});

const AT = "2026-11-22T10:00:00.000Z";
const SHA = (c: string): string => c.repeat(64);
const screen = (id: string, choices: Screen["choices"], extra: Partial<Screen> = {}): Screen => ({ id, title: `Screen ${id}`, happens: `On ${id}.`, locationId: "hall", roleIds: ["ada"], lines: [], choices, ...extra });

function game(extra: Partial<Game> = {}): Game {
  return {
    slug: "night-train",
    title: "Night train",
    concepts: [
      { id: "c-1", title: "One", premise: "A train.", look: "Ink.", roles: [{ name: "Ada", card: "A tall woman." }], picked: true },
      { id: "c-2", title: "Two", premise: "A boat.", look: "Oil.", roles: [{ name: "Ada", card: "A tall woman." }] },
    ],
    start: "s-1",
    flags: [],
    roles: [{ id: "ada", name: "Ada", card: "A tall woman in a grey coat." }],
    locations: [{ id: "hall", name: "The hall", card: "A long stone hall." }],
    screens: [
      screen("s-1", [{ id: "c1", label: "Go", to: "s-2" }], {
        lines: [{ id: "l1", roleId: "ada", text: "We go on.", direction: "whispering", takes: [{ id: "t1", blobSha: SHA("b"), voiceId: "v", chars: billedChars({ text: "We go on.", direction: "whispering" }), at: AT }, { id: "t2", blobSha: SHA("c"), voiceId: "v", chars: 3, at: AT }] }],
        image: { variants: [{ id: "v1", blobSha: SHA("a"), prompt: "p", refs: ["plate:hall"], at: AT }, { id: "v2", blobSha: SHA("d"), prompt: "p", refs: ["plate:hall"], at: AT }] },
      }),
      screen("s-2", [], { ending: { kind: "good", name: "Home" } }),
    ],
    proposals: [
      { id: "bp-1", from: "s-2", options: [[screen("s-2", [{ id: "c2", label: "On", to: "s-3" }]), screen("s-3", [], { ending: { kind: "bad", name: "Lost" } })], [screen("s-2", [{ id: "c3", label: "Back", to: "s-4" }]), screen("s-4", [], { ending: { kind: "neutral", name: "Stay" } })], [screen("s-5", [])]] },
      { id: "bp-2", from: "s-1", options: [[screen("s-6", [])], [screen("s-7", [])], [screen("s-8", [])]] },
    ],
    createdAt: AT,
    updatedAt: AT,
    ...extra,
  };
}

async function seed(g: Game): Promise<void> {
  await mkdir(path.join(gamesRoot(), g.slug), { recursive: true });
  await writeFile(path.join(gamesRoot(), g.slug, "game.json"), JSON.stringify(g), "utf8");
}

const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const code = (r: { ok: boolean; error?: { code: string } }): string | undefined => (r.ok ? "ok" : r.error?.code);

describe("mutateGame", () => {
  it("refuses a stale updatedAt and writes nothing; a current one writes and moves the stamp on", async () => {
    await seed(game());
    const stale = await mutateGame("night-train", (g) => ({ ok: true, value: { ...g, title: "Lost" } }), { expectUpdatedAt: "2026-11-21T00:00:00.000Z" });
    expect(code(stale)).toBe("conflict");
    expect((await readGame("night-train")).title).toBe("Night train");
    const saved = must(await mutateGame("night-train", (g) => ({ ok: true, value: { ...g, title: "Found" } }), { expectUpdatedAt: AT }));
    expect(saved.game.title).toBe("Found");
    expect(saved.game.updatedAt > AT).toBe(true);
    expect(saved.findings).toEqual([]);
    // The stamp it just wrote is the one the next edit must name.
    expect(code(await mutateGame("night-train", (g) => ({ ok: true, value: g }), { expectUpdatedAt: AT }))).toBe("conflict");
    expect(code(await mutateGame("night-train", (g) => ({ ok: true, value: g }), { expectUpdatedAt: saved.game.updatedAt }))).toBe("ok");
  });

  it("two writes at once are applied one after the other, neither lost", async () => {
    await seed(game());
    await Promise.all([
      mutateGame("night-train", (g) => ({ ok: true, value: { ...g, title: `${g.title} A` } })),
      mutateGame("night-train", (g) => ({ ok: true, value: { ...g, title: `${g.title} B` } })),
    ]);
    expect((await readGame("night-train")).title).toMatch(/^Night train (A B|B A)$/);
  });

  it("answers the door's refusal as invalid, an absent game as not-found, a slug change as refused", async () => {
    await seed(game());
    expect(code(await mutateGame("night-train", (g) => ({ ok: true, value: { ...g, title: "" } })))).toBe("invalid");
    expect(code(await mutateGame("nobody-here", (g) => ({ ok: true, value: g })))).toBe("not-found");
    expect(code(await mutateGame("night-train", (g) => ({ ok: true, value: { ...g, slug: "other-one" } })))).toBe("refused");
  });
});

describe("every act round-trips with findings", () => {
  it("pickConcept moves the pick", async () => {
    await seed(game());
    const s = must(await pickConcept("night-train", "c-2"));
    expect(s.game.concepts.map((c) => c.picked === true)).toEqual([false, true]);
    expect("picked" in (s.game.concepts[0] ?? {})).toBe(false);
    expect(s.findings).toEqual([]);
    expect((await readGame("night-train")).concepts[1]?.picked).toBe(true);
    expect(code(await pickConcept("night-train", "c-9"))).toBe("not-found");
  });

  it("keepBranch merges the kept options' screens, joining the choices of a screen two of them restate, and records kept", async () => {
    await seed(game());
    const s = must(await keepBranch("night-train", "bp-1", [1, 0]));
    const s2 = s.game.screens.find((x) => x.id === "s-2");
    expect(s2?.choices.map((c) => c.id)).toEqual(["c2", "c3"]);
    expect(s.game.screens.map((x) => x.id)).toEqual(["s-1", "s-2", "s-3", "s-4"]);
    expect(s.game.proposals?.find((p) => p.id === "bp-1")?.kept).toEqual([0, 1]);
    // s-2 kept its "Home" ending and gained choices: the validator says the old ending now leads on.
    expect(s.findings).toEqual([]);
    expect((await readGame("night-train")).screens).toHaveLength(4);
    expect(code(await keepBranch("night-train", "bp-1", [2]))).toBe("refused");
    expect(code(await keepBranch("night-train", "bp-2", [3]))).toBe("not-found");
    expect(code(await keepBranch("night-train", "bp-2", []))).toBe("invalid");
    expect(code(await keepBranch("night-train", "bp-9", [0]))).toBe("not-found");
  });

  it("a kept orphan option comes back with its finding", async () => {
    await seed(game());
    const s = must(await keepBranch("night-train", "bp-2", [0]));
    expect(s.findings.map((f) => [f.kind, f.screenId])).toContainEqual(["orphan", "s-6"]);
  });

  it("dropBranch removes an unkept proposal and refuses a kept one", async () => {
    await seed(game());
    const s = must(await dropBranch("night-train", "bp-2"));
    expect(s.game.proposals?.map((p) => p.id)).toEqual(["bp-1"]);
    must(await keepBranch("night-train", "bp-1", [0]));
    expect(code(await dropBranch("night-train", "bp-1"))).toBe("refused");
    expect(code(await dropBranch("night-train", "bp-2"))).toBe("not-found");
  });

  it("pickVariant and setActiveTake pick held ids and refuse others", async () => {
    await seed(game());
    expect(must(await pickVariant("night-train", "s-1", "v2")).game.screens[0]?.image?.picked).toBe("v2");
    expect(code(await pickVariant("night-train", "s-1", "v3"))).toBe("not-found");
    expect(code(await pickVariant("night-train", "s-2", "v1"))).toBe("not-found");
    expect(code(await pickVariant("night-train", "s-9", "v1"))).toBe("not-found");
    const t = must(await setActiveTake("night-train", "s-1", "l1", "t1"));
    expect(t.game.screens[0]?.lines[0]?.active).toBe("t1");
    expect(t.findings).toEqual([]);
    expect(code(await setActiveTake("night-train", "s-1", "l1", "t9"))).toBe("not-found");
    expect(code(await setActiveTake("night-train", "s-1", "l9", "t1"))).toBe("not-found");
  });

  it("editLine changes the words and keeps the takes, which then read stale; an empty direction clears it", async () => {
    await seed(game());
    const before = (await readGame("night-train")).screens[0]?.lines[0];
    if (before === undefined) throw new Error("no line");
    expect(takeIsStale(before, before.takes[0] as never)).toBe(false);
    expect(takeIsStale(before, before.takes[1] as never)).toBe(true);
    const s = must(await editLine("night-train", "s-1", "l1", { text: "We turn back now." }));
    const l = s.game.screens[0]?.lines[0];
    expect(l?.text).toBe("We turn back now.");
    expect(l?.direction).toBe("whispering");
    expect(l?.takes).toHaveLength(2);
    expect(takeIsStale(l as never, l?.takes[0] as never)).toBe(true);
    const cleared = must(await editLine("night-train", "s-1", "l1", { direction: "" })).game.screens[0]?.lines[0];
    expect(cleared !== undefined && "direction" in cleared).toBe(false);
    expect(code(await editLine("night-train", "s-1", "l1", {}))).toBe("invalid");
    expect(code(await editLine("night-train", "s-1", "l1", { text: "x".repeat(241) }))).toBe("invalid");
    expect(code(await editLine("night-train", "s-1", "l9", { text: "Hi" }))).toBe("not-found");
  });

  it("castRole writes the voice onto the role", async () => {
    await seed(game());
    expect(must(await castRole("night-train", "ada", { voiceId: "abcdefghij" })).game.roles[0]?.voiceId).toBe("abcdefghij");
    expect(code(await castRole("night-train", "bob", { voiceId: "abcdefghij" }))).toBe("not-found");
  });
});

describe("a read-only game", () => {
  it("refuses every owner act and stays as it was", async () => {
    await seed(game({ readOnly: { owner: "dev-desk", ownerName: "desk", at: AT } }));
    const acts = [
      pickConcept("night-train", "c-2"),
      keepBranch("night-train", "bp-1", [0]),
      dropBranch("night-train", "bp-2"),
      pickVariant("night-train", "s-1", "v2"),
      setActiveTake("night-train", "s-1", "l1", "t1"),
      editLine("night-train", "s-1", "l1", { text: "No." }),
      castRole("night-train", "ada", { voiceId: "abcdefghij" }),
    ];
    const rs = await Promise.all(acts);
    expect(rs.map(code)).toEqual(new Array(acts.length).fill("refused"));
    expect(rs[0]?.ok === false ? rs[0].error.message : "").toBe("night-train is read-only here: the device dev-desk owns it");
    expect((await readGame("night-train")).updatedAt).toBe(AT);
  });
});

describe("a screens art ask, chunked across the seat", () => {
  const g = game({ screens: Array.from({ length: 9 }, (_, i) => screen(`s-${i + 1}`, [], { locationId: i < 2 ? "dock" : "hall" })), locations: [{ id: "hall", name: "Hall", card: "A hall.", plateSha: SHA("e") }, { id: "dock", name: "Dock", card: "A dock." }], roles: [{ id: "ada", name: "Ada", card: "A woman.", sheetSha: SHA("f") }] });
  const variants = g.screens.flatMap((s) => ["v1", "v2", "v3"].map((v) => ({ screenId: s.id, variantId: v })));

  it("puts the plate it draws and the screens that need it in the first chunk, the rest evenly after, a screen never split", () => {
    const chunks = artChunks(g, { sheets: [], plates: ["dock"], variants }, 4);
    expect(chunks).toHaveLength(4);
    expect(chunks[0]).toEqual({ sheets: [], plates: ["dock"], variants: variants.slice(0, 6) });
    expect(chunks.slice(1).map((c) => c.variants.length)).toEqual([9, 6, 6]);
    expect(chunks.flatMap((c) => c.variants)).toEqual(variants);
    for (const c of chunks) expect(new Set(c.variants.map((v) => v.screenId)).size * 3).toBe(c.variants.length);
  });

  it("with nothing to draw first, every slot takes variants; one slot takes all", () => {
    const held = { ...g, locations: g.locations.map((l) => ({ ...l, plateSha: SHA("e") })) };
    expect(artChunks(held, { sheets: [], plates: [], variants }, 4).map((c) => c.variants.length)).toEqual([9, 6, 6, 6]);
    expect(artChunks(held, { sheets: [], plates: [], variants }, 1)).toEqual([{ sheets: [], plates: [], variants }]);
  });
});
