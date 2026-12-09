// A NEW GAME'S LOOK STEP (spark games S3 WP-L4), after the concept pick and before the room - the Server Actions of
// /games/new and the room over a temp games root and a temp kernel, the session stubbed. The agent's three art and
// three HUD styles land on a game with no screen; the step draws over what exists - the concept's first sentence on a
// flat ground in the HUD's colours, never a stock picture; a sample of one art style is drawn from the concept on a
// receipt, confirmed dry and landed on the style (never a screen); the owner picks one art style and one HUD, and the
// step then shows the picks, the sample in the screen's place and the way on to the room. DRY draws only; nothing
// opens foundry-out.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The room reads its remembered device through the shell's store; here a real one over nothing stored.
vi.mock("../../app/(studio)/_shell/Providers.tsx", async () => {
  const [{ createStore }, { KEYS }, { readJson }] = await Promise.all([import("@gt/ui/storage/store"), import("../../app/(studio)/_shell/keys.ts"), import("../../app/(studio)/_shell/plain.ts")]);
  const made = createStore(KEYS, () => null, readJson);
  if (!made.ok) throw made.error;
  return { useShell: () => ({ store: made.value, toast: () => undefined }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-games-new-look-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["SPEND_STORE"] = "memory";
  process.env["GRAVITONE_PRODUCE_SIDE"] = "real";
  return dir;
});

vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => ({ kind: "firebase", uid: "u-7", authTime: 0, exp: 0 }) }));

import { rmSync } from "node:fs";
import path from "node:path";

import { ok } from "@gt/domain/errors";
import type { ArtStyle, HudStyle } from "@gt/domain/gameLook";
import { proposeLookIn } from "@gt/domain/gameLookPropose";
import { closeProcessKernel, processKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";

import { pickArtAction, pickHudAction, pickShellAction, readShellAction, sayAction } from "../../app/(studio)/games/[slug]/_actions/acts.ts";
import { askArtSampleAction, askOrnamentsAction, confirmAskAction } from "../../app/(studio)/games/[slug]/_actions/asks.ts";
import { shownLook } from "../../app/(studio)/games/_port/look.ts";
import { serverGames } from "../../app/(studio)/games/_port/port.ts";
import { createGameAction, pickConceptAction } from "../../app/(studio)/games/new/actions.ts";
import { LookStep, type LookStepActs } from "../../app/(studio)/games/new/LookStep.tsx";
import { LookHost } from "../../app/(studio)/games/[slug]/_look/LookHost.tsx";
import { CONCEPT_SCREEN, stepScreens } from "../../app/(studio)/games/[slug]/_look/previewScreens.ts";
import { roomModel } from "../../app/(studio)/games/[slug]/_room/model.ts";
import { LiveProvider, RoomProvider, type RoomCtx } from "../../app/(studio)/games/[slug]/_room/RoomContext.tsx";
import type { RoomActs } from "../../app/(studio)/games/[slug]/_room/acts.ts";
import { initialState } from "../../app/(studio)/games/[slug]/_room/state.ts";
import { mutateGame, readGame, writeGame } from "../../lib/games/store.ts";
import { driveArt } from "../../lib/producers/gameArt.ts";

const SLUG = "lamp-row";
const PREMISE = "A lamplighter keeps the last gas street of a drowned city. Each lamp she lights wakes a ghost.";
const FIRST = "A lamplighter keeps the last gas street of a drowned city.";

const art = (name: string, look: string): Pick<ArtStyle, "name" | "look"> => ({ name, look });
const hud = (name: string, accent: string): Omit<HudStyle, "id" | "origin"> => ({
  name,
  idea: "Words on a brass plate.",
  fonts: { display: "cinzel", text: "zilla" },
  scale: { subtitle: 3.2, speaker: 2.2, choice: 2.8 },
  colors: { subtitle: "#f3e6c8", speaker: "#f2a33a", panel: "#0d0b08eb", choice: "#2a1f14f0", choiceText: "#f3e6c8", accent },
  panel: { shape: "bar", position: "bottom", width: 1 },
  choices: { shape: "plate", layout: "row" },
});

const value = <T,>(r: { ok: true; value: T } | { ok: false; error: { error: string } }): T => {
  if (!r.ok) throw new Error(r.error.error);
  return r.value;
};
const never = (): Promise<never> => Promise.reject(new Error("pressed during a server render"));
const ACTS: LookStepActs = { say: sayAction, pickHud: pickHudAction, pickArt: pickArtAction, pickShell: pickShellAction, readShell: readShellAction, saveTweak: never, dropHud: never, askArtSample: askArtSampleAction, askOrnaments: askOrnamentsAction, confirm: confirmAskAction };

async function view() {
  const v = await serverGames().room(SLUG);
  if (v === undefined) throw new Error("the game is gone");
  return v;
}
/** The room's Look department over the same game, as the room mounts it (its two contexts, nothing pressed). */
async function renderRoomLook(): Promise<string> {
  const v = await view();
  const m = roomModel(v);
  const acts = new Proxy({}, { get: () => never }) as RoomActs;
  const room: RoomCtx = { m, s: { ...initialState(m.start ?? "s-1", 1), lens: "look" }, dispatch: () => undefined, stage: { toBeat: () => undefined, centre: () => undefined, reveal: () => undefined }, select: () => undefined, picture: () => undefined, plate: () => undefined, sheet: () => undefined, elsewhere: "elsewhere", acts, refresh: () => undefined, play: () => undefined };
  const live = { side: "real", head: 0, presence: "none", waiting: false, jobs: [], casting: {}, rounds: {}, stale: [], dryOnly: true } as const;
  const target = { device: "tv", safe: false, setDevice: () => undefined, setSafe: () => undefined } as const;
  return renderToStaticMarkup(h(RoomProvider, { value: room, children: h(LiveProvider, { value: live, children: h(LookHost, { look: v.look, shells: v.shells, overlay: null, onOverlay: () => undefined, target, onMenu: () => undefined }) }) }));
}
const render = async (): Promise<string> => renderToStaticMarkup(h(LookStep, { view: await view(), live: { jobs: [] }, acts: ACTS }));

let store: Store;

beforeAll(async () => {
  const k = processKernel(path.join(ROOT, "kernel.sqlite"));
  if (!k.ok) throw k.error;
  store = k.value.store;
  await createGameAction({ slug: SLUG, title: "Lamp Row" });
  const g = await readGame(SLUG);
  await writeGame({ ...g, concepts: [{ id: "c-1", title: "Lamp Row", premise: PREMISE, look: "Ink and wash, sodium amber.", roles: [{ name: "Ines", card: "A lamplighter, 40, oilskin coat." }] }] });
  expect(value(await pickConceptAction({ slug: SLUG, conceptId: "c-1" }))).toEqual({ slug: SLUG });
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("the look step of a new game", () => {
  it("takes the agent's three art and three HUD styles on a game with no screen", async () => {
    const rounds = [
      ["art", [art("Sodium Woodcut", "Two-block woodcut, soot black and sodium amber."), art("Tin Icons", "Egg tempera on dented tin."), art("Smog Poster", "1930s travel-poster gouache.")]],
      ["hud", [hud("Lease Board", "#c9a24a"), hud("Mission Ledger", "#3f6b5c"), hud("Verdigris Wire", "#e0703a")]],
    ] as const;
    for (const [kind, items] of rounds) {
      const w = await mutateGame(SLUG, (g) => {
        const p = proposeLookIn(g, shownLook(g).look, kind, items);
        return p.ok ? ok(p.value.game) : p;
      });
      expect(w.ok).toBe(true);
    }
    const g = await readGame(SLUG);
    expect(g.screens).toEqual([]);
    expect((g.look?.art ?? []).map((a) => a.name)).toEqual(["Lamp Row", "Sodium Woodcut", "Tin Icons", "Smog Poster"]);
    expect((g.look?.hud ?? []).map((x) => x.round)).toEqual([1, 1, 1]);
  });

  it("draws over what exists: the concept's first sentence on a flat ground in the HUD's colours", async () => {
    const v = await view();
    const at = stepScreens(v, v.look);
    expect(at.start).toBe(CONCEPT_SCREEN);
    expect(at.screens.get(CONCEPT_SCREEN)?.lines.map((l) => l.text)).toEqual([FIRST]);
    expect(at.screens.get(CONCEPT_SCREEN)?.picture).toBeUndefined();
    const html = await render();
    expect(html).toContain('role="img" aria-label="not drawn"');
    expect(html).toContain(FIRST);
    expect(html).toContain(">Skip<");
    expect(html).not.toContain("draw ornaments");
  });

  it("prices a sample of the concept, lands it dry on the style and never on a screen", async () => {
    const woodcut = (await readGame(SLUG)).look?.art?.find((a) => a.name === "Sodium Woodcut");
    if (woodcut === undefined) throw new Error("no woodcut");
    const ask = value(await askArtSampleAction({ slug: SLUG, artId: woodcut.id }));
    expect(ask).toMatchObject({ producer: "game-art", units: 1, usd: 0, what: "1 sample in Sodium Woodcut of the concept on the Codex seat" });
    const c = value(await confirmAskAction({ receiptId: ask.receiptId, mode: "dry" }));
    if (c.kind !== "launched") throw new Error("stale");
    const report = await driveArt(store, c.jobIds[0] as string, { dryOnly: true });
    expect(report.ok ? report.value.outcome : report.error.message).toBe("done");
    const g = await readGame(SLUG);
    const landed = g.look?.art?.find((a) => a.id === woodcut.id);
    expect(landed?.sampleSha).toMatch(/^[0-9a-f]{64}$/);
    expect(landed?.sampleDry).toBe(true);
    expect(landed?.sampleScreenId).toBeUndefined();
    expect(g.screens).toEqual([]);
  });

  it("takes the owner's pick of one art style and one HUD; the step shows them, the sample and the way on", async () => {
    const g = await readGame(SLUG);
    const woodcut = g.look?.art?.find((a) => a.name === "Sodium Woodcut")?.id ?? "";
    const ledger = g.look?.hud?.find((x) => x.name === "Mission Ledger")?.id ?? "";
    const a = value(await pickArtAction({ slug: SLUG, id: woodcut, expectUpdatedAt: g.updatedAt }));
    value(await pickHudAction({ slug: SLUG, id: ledger, expectUpdatedAt: a.updatedAt }));
    const after = await readGame(SLUG);
    expect([after.look?.pickedArt, after.look?.pickedHud]).toEqual([woodcut, ledger]);
    const html = await render();
    expect(html).toContain("Sodium Woodcut · sample");
    expect(html).toContain("sample · concept · dry");
    expect(html).toContain(">Continue<");
    expect(html).toContain('href="/games/lamp-row"');
  });

  it("the room's Look department stands on the same preview while the game has no screen", async () => {
    const html = await renderRoomLook();
    expect(html).toContain("Sodium Woodcut · sample");
    expect(html).toContain(FIRST);
    expect(html).toContain("concept");
    expect(html).not.toContain('role="img" aria-label="not drawn"');
  });
});
