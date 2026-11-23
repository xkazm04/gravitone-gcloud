import { describe, expect, it } from "vitest";

import { parseGame } from "../src/game.schema.ts";
import type { Game } from "../src/game.ts";
import type { GameLook, HudStyle } from "../src/gameLook.ts";
import { dropHudIn, pickArtIn, pickHudIn, saveTweakIn } from "../src/gameLookActs.ts";
import { parseGameLook } from "../src/gameLook.schema.ts";
import { validateGame } from "../src/gameValidate.ts";
import { CLEAN } from "./fixtures/game.clean.ts";

// A GAME'S LOOK ON THE DOOR (spark games S3 WP-L1): the door refuses each bad shape and names where; a dangling pick is
// a finding, not a refusal; the owner's pure acts keep a proposal intact and refuse a dangling pick.

const HUD: HudStyle = {
  id: "hud-placard",
  name: "Rain-soaked placard",
  origin: "stand-in",
  idea: "Bill-posted words on wet brick.",
  fonts: { display: "plex-condensed", text: "zilla" },
  scale: { subtitle: 3.6, speaker: 2.6, choice: 3.2 },
  colors: { subtitle: "#f4efe4", speaker: "#ffb347", panel: "#0d0f0ccc", choice: "#ffb347e6", choiceText: "#14110c", accent: "#6fa58c" },
  panel: { shape: "bar", position: "bottom", width: 1 },
  choices: { shape: "ribbon", layout: "row" },
};
const LOOK: GameLook = { hud: [HUD, { ...HUD, id: "hud-cinema", name: "Clean cinema", origin: "agent" }], art: [{ id: "art-ink", name: "Ink", origin: "agent", look: "Pen and ink." }] };
const bentHud = (over: Record<string, unknown>): unknown => ({ hud: [{ ...HUD, ...over }] });

describe("the look's door", () => {
  it("admits a whole look on the game", () => {
    expect(parseGame({ ...CLEAN, look: { ...LOOK, pickedHud: "hud-placard", pickedArt: "art-ink" } }).ok).toBe(true);
  });

  it.each([
    ["a face outside the curated set", bentHud({ fonts: { display: "comic-sans", text: "zilla" } }), /^game look: hud\.0\.fonts\.display: /],
    ["a colour that is not hex", bentHud({ colors: { ...HUD.colors, accent: "red" } }), /^game look: hud\.0\.colors\.accent: a colour is #rrggbb or #rrggbbaa$/],
    ["a panel shape not in the enum", bentHud({ panel: { ...HUD.panel, shape: "star" } }), /^game look: hud\.0\.panel\.shape: /],
    ["a position not in the enum", bentHud({ panel: { ...HUD.panel, position: "left" } }), /^game look: hud\.0\.panel\.position: /],
    ["a subtitle past the editor's bound", bentHud({ scale: { ...HUD.scale, subtitle: 5.5 } }), /^game look: hud\.0\.scale\.subtitle: /],
    ["a panel narrower than the editor allows", bentHud({ panel: { ...HUD.panel, width: 0.2 } }), /^game look: hud\.0\.panel\.width: /],
    ["an ornament with a bad sha", bentHud({ ornaments: { corner: { blobSha: "abc", prompt: "p", at: "2026-11-22T10:00:00.000Z" } } }), /^game look: hud\.0\.ornaments\.corner\.blobSha: /],
    ["an art sample with a bad sha", { art: [{ id: "a", name: "A", origin: "agent", look: "x", sampleSha: "nope" }] }, /^game look: art\.0\.sampleSha: /],
    ["an origin outside the three", bentHud({ origin: "fixture" }), /^game look: hud\.0\.origin: /],
    ["a proposal claimed as the owner's", { hud: [{ ...HUD, origin: "owner" }] }, /^game look: hud: a HUD is the owner's \(origin owner\) exactly when it is tuned/],
    ["a tuned HUD not marked the owner's", { hud: [HUD, { ...HUD, id: "t1", origin: "agent", parent: "hud-placard" }] }, /^game look: hud: a HUD is the owner's/],
    ["an unknown key", bentHud({ glow: true }), /^game look: hud\.0: /],
    ["two HUDs under one id", { hud: [HUD, HUD] }, /^game look: hud: two HUD styles share one id$/],
    ["a tuned HUD whose parent is not held", { hud: [{ ...HUD, id: "hud-t", origin: "owner", parent: "hud-gone" }] }, /^game look: hud: a tuned HUD names a parent/],
    ["a tuned HUD tuned from a tuned HUD", { hud: [HUD, { ...HUD, id: "t1", origin: "owner", parent: "hud-placard" }, { ...HUD, id: "t2", origin: "owner", parent: "t1" }] }, /^game look: hud: a tuned HUD names a parent/],
  ])("refuses %s, by path", (_what, look, sentence) => {
    const r = parseGameLook(look);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.message).toMatch(sentence);
  });

  it("the game door names the look's path", () => {
    const r = parseGame({ ...CLEAN, look: bentHud({ colors: { ...HUD.colors, panel: "#12" } }) });
    expect(!r.ok && r.error.message).toMatch(/^game: look\.hud\.0\.colors\.panel: /);
  });

  it("admits a dangling pick, and the validator finds it", () => {
    const g: Game = { ...CLEAN, look: { ...LOOK, pickedHud: "hud-gone" } };
    expect(parseGame(g).ok).toBe(true);
    expect(validateGame(g)).toEqual([{ kind: "look-dangling-pick", at: "pickedHud", message: "The picked HUD `hud-gone` is not among the game's HUD styles." }]);
  });
});

describe("the owner's pure look acts", () => {
  const g: Game = { ...CLEAN, look: LOOK };

  it("a pick names a held id; a dangling one is refused, and null clears it", () => {
    const p = pickHudIn(g, LOOK, "hud-cinema");
    expect(p.ok && p.value.look?.pickedHud).toBe("hud-cinema");
    expect(pickHudIn(g, LOOK, "hud-gone")).toMatchObject({ ok: false, error: { code: "not-found" } });
    expect(pickArtIn(g, LOOK, "art-gone")).toMatchObject({ ok: false, error: { code: "not-found" } });
    const none = pickHudIn(g, { ...LOOK, pickedHud: "hud-cinema" }, null);
    expect(none.ok && "pickedHud" in (none.value.look ?? {})).toBe(false);
  });

  it("a kept tweak of a proposal is a new HUD naming it as parent, appended and picked; the proposal is untouched", () => {
    const t = saveTweakIn(g, LOOK, "hud-placard", { ...HUD, scale: { ...HUD.scale, subtitle: 4.2 } });
    if (!t.ok) throw t.error;
    expect(t.value.id).toBe("hud-placard-tuned");
    const hud = t.value.game.look?.hud ?? [];
    expect(hud.map((h) => [h.id, h.name, h.origin, h.parent])).toEqual([
      ["hud-placard", "Rain-soaked placard", "stand-in", undefined],
      ["hud-cinema", "Clean cinema", "agent", undefined],
      ["hud-placard-tuned", "Rain-soaked placard · tuned", "owner", "hud-placard"],
    ]);
    expect(hud[0]).toEqual(HUD);
    expect(hud[2]?.scale.subtitle).toBe(4.2);
    expect(t.value.game.look?.pickedHud).toBe("hud-placard-tuned");
    expect(parseGame(t.value.game).ok).toBe(true);

    // a second keep of the proposal gets its own id; a keep of the tuned one rewrites it in place
    const l1 = t.value.game.look ?? {};
    const t2 = saveTweakIn(g, l1, "hud-placard", HUD);
    expect(t2.ok && t2.value.id).toBe("hud-placard-tuned-2");
    const t3 = saveTweakIn(g, l1, "hud-placard-tuned", { ...HUD, id: "x", name: "Renamed", scale: { ...HUD.scale, subtitle: 2.5 } });
    if (!t3.ok) throw t3.error;
    expect(t3.value.id).toBe("hud-placard-tuned");
    expect(t3.value.game.look?.hud?.map((h) => h.id)).toEqual(["hud-placard", "hud-cinema", "hud-placard-tuned"]);
    expect(t3.value.game.look?.hud?.[2]).toMatchObject({ name: "Rain-soaked placard · tuned", parent: "hud-placard", scale: { subtitle: 2.5 } });
  });

  it("drops only a tuned HUD, and a dropped pick falls back to its parent", () => {
    const t = saveTweakIn(g, LOOK, "hud-placard", HUD);
    if (!t.ok) throw t.error;
    const l = t.value.game.look ?? {};
    expect(dropHudIn(g, l, "hud-placard")).toMatchObject({ ok: false, error: { code: "refused" } });
    const d = dropHudIn(g, l, "hud-placard-tuned");
    expect(d.ok && d.value.look).toMatchObject({ pickedHud: "hud-placard", hud: [{ id: "hud-placard" }, { id: "hud-cinema" }] });
  });
});
