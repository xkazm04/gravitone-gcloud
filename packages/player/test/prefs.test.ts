import { describe, expect, it } from "vitest";

import type { HudStyle } from "@gt/domain/gameLook";
import { DEFAULT_PREFS, type Prefs } from "@gt/domain/gameSave";
import { parsePrefs } from "@gt/domain/gameSave.schema";

import { MIX, Mixer, type MixerPrefs } from "../src/audio/mixer.ts";
import {
  dressHud,
  dressSkin,
  noticesShown,
  PLAIN_FACE,
  PLAIN_HUD_FONT,
  prefRows,
  ROLE_VOLUMES_MAX,
  roleLevel,
  voicesOf,
  withPref,
} from "../src/shell/prefs.ts";
import { waitsForVoice } from "../src/state/waits.ts";
import { FakeContext, settled } from "./fakeAudio.ts";
import { GAME, SHA } from "./fixtureGame.ts";

// THE SETTINGS GAPS (spark game-mechanics WP-4): the new rows over a Prefs made before them, a voice per role in the mixer,
// and the face and box the stage is dressed in.

const BEFORE: Prefs = DEFAULT_PREFS;
const TAKE = { id: "t1", blobSha: SHA("9"), voiceId: "v", chars: 6, at: GAME.createdAt };
/** The fixture with every line of the pier recorded: the narrator and Mara are heard. */
const VOICED = { ...GAME, screens: GAME.screens.map((s) => (s.id === "s-101" ? { ...s, lines: s.lines.map((l) => ({ ...l, takes: [TAKE] })) } : s)) };
const WITH_COUNTERS = { ...VOICED, mechanics: { counters: { notices: true } } };
const row = (p: Prefs, id: string, game = WITH_COUNTERS) => prefRows(p, game).find((r) => r.id === id);
const stepOf = (p: Prefs, id: string): string | undefined => {
  const r = row(p, id);
  return r?.steps[r.at];
};

describe("a Prefs made before the new keys", () => {
  it("is admitted by the door and reads every new row at its default", () => {
    const old = parsePrefs({ ...BEFORE });
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect([waitsForVoice(old.value), noticesShown(old.value), roleLevel(old.value, "mara"), roleLevel({ roleVolumes: { mara: 0 } }, undefined)]).toEqual([true, true, 1, 1]);
    expect(["waitVoice", "notices", "plainFont", "box", "role:mara"].map((id) => stepOf(old.value, id))).toEqual(["Yes", "Shown", "Game", "Game", "10"]);
  });

  it("a row set back to its default drops its key: what is written is what was asked", () => {
    let p = withPref(BEFORE, "waitVoice", 0);
    p = withPref(p, "notices", 0);
    p = withPref(p, "plainFont", 1);
    p = withPref(p, "box", 9);
    p = withPref(p, "role:mara", 3);
    expect(p).toEqual({
      ...BEFORE,
      waitVoice: false,
      notices: false,
      plainFont: true,
      box: 8,
      roleVolumes: { mara: 3 },
    });
    expect(parsePrefs(p).ok).toBe(true);
    for (const [id, at] of [
      ["waitVoice", 1],
      ["notices", 1],
      ["plainFont", 0],
      ["box", 0],
      ["role:mara", 10],
    ] as const)
      p = withPref(p, id, at);
    expect(p).toEqual(BEFORE);
  });

  it("a step a row does not have changes nothing", () => {
    expect(withPref(BEFORE, "box", 12)).toBe(BEFORE);
    expect(withPref(BEFORE, "role:mara", 11)).toBe(BEFORE);
    expect(withPref(BEFORE, "role:", 3)).toBe(BEFORE);
  });
});

describe("a voice per role", () => {
  it("lists the roles heard, by name, the narrator first, under Voices", () => {
    expect(voicesOf(VOICED)).toEqual([
      { id: "narrator", name: "Narrator" },
      { id: "mara", name: "Mara" },
    ]);
    const ids = prefRows(BEFORE, VOICED).map((r) => r.id);
    expect(ids.slice(ids.indexOf("voice"), ids.indexOf("voice") + 4)).toEqual(["voice", "role:narrator", "role:mara", "sfx"]);
    expect(prefRows(BEFORE).some((r) => r.id.startsWith("role:"))).toBe(false);
  });

  it("a role with no recorded take has no row", () => {
    expect(voicesOf(GAME)).toEqual([]);
    const silent = {
      ...VOICED,
      roles: [...GAME.roles, { id: "ghost", name: "Ghost", card: "Never speaks." }],
    };
    expect(voicesOf(silent).map((v) => v.id)).toEqual(["narrator", "mara"]);
  });

  it("a row that would move nothing in this game is not drawn: no voice, no wait for one; no counters or trust, no notices", () => {
    const ids = (g: Parameters<typeof prefRows>[1]): readonly string[] => prefRows(BEFORE, g).map((r) => r.id);
    expect(ids(GAME).filter((id) => ["waitVoice", "notices"].includes(id) || id.startsWith("role:"))).toEqual([]);
    expect(ids(VOICED)).toContain("waitVoice");
    expect(ids(VOICED)).not.toContain("notices");
    expect(ids({ ...GAME, mechanics: { trust: { notices: true } } })).toContain("notices");
    expect(ids(WITH_COUNTERS).slice(-1)).toEqual(["notices"]);
    // With no game every row is there, in the same order, so a row can be moved by its id.
    expect(ids(undefined).filter((id) => ids(WITH_COUNTERS).includes(id))).toEqual(ids(WITH_COUNTERS).filter((id) => !id.startsWith("role:")));
  });

  it("never holds more role volumes than the door admits: the one moved longest ago goes", () => {
    let p = BEFORE;
    for (let i = 0; i <= ROLE_VOLUMES_MAX; i++) p = withPref(p, `role:r${i}`, 2);
    expect(Object.keys(p.roleVolumes ?? {})).toHaveLength(ROLE_VOLUMES_MAX);
    expect(p.roleVolumes?.["r0"]).toBeUndefined();
    expect(parsePrefs(p).ok).toBe(true);
  });

  function rig(prefs: MixerPrefs) {
    const ctx = new FakeContext();
    ctx.gesture = true;
    ctx.state = "running";
    const files = new Map([
      ["hello", "hello:3"],
      ["dock", "dock:60"],
    ]);
    const mixer = new Mixer({
      context: ctx,
      media: (sha) => (files.has(sha) ? `/m/${sha}` : undefined),
      prefs,
      fetch: async (url) => new TextEncoder().encode(files.get(url.slice(3)) ?? "").buffer,
    });
    return { ctx, mixer };
  }
  const FULL: MixerPrefs = {
    volumes: { main: 1, music: 1, sfx: 1, voice: 1 },
    duck: true,
  };

  it("speaks a role's take at its level on top of the voice volume, and moves it while it plays", async () => {
    const r = rig({
      ...FULL,
      volumes: { ...FULL.volumes, voice: 0.8 },
      roleVolumes: { mara: 4 },
    });
    void r.mixer.voice("hello", "mara");
    await settled();
    expect(r.ctx.chain(r.ctx.named("hello"))).toEqual([0.4, 0.8, 1]);
    r.mixer.setPrefs({ ...FULL, roleVolumes: { mara: 7 } });
    r.ctx.pass(MIX.smooth);
    expect(r.ctx.chain(r.ctx.named("hello"))[0]).toBeCloseTo(0.7);
  });

  it("a role left alone, and a take with no role, speak at full", async () => {
    const r = rig({ ...FULL, roleVolumes: { mara: 4 } });
    void r.mixer.voice("hello", "narrator");
    await settled();
    expect(r.ctx.chain(r.ctx.named("hello"))[0]).toBe(1);
  });

  it("a role turned down to nothing holds no music down", async () => {
    const r = rig({ ...FULL, roleVolumes: { mara: 0 } });
    r.mixer.music({
      id: "dock",
      name: "dock",
      kind: "music",
      blobSha: "dock",
      seconds: 60,
    });
    await settled();
    r.ctx.pass(MIX.crossfade);
    void r.mixer.voice("hello", "mara");
    await settled();
    r.ctx.pass(1);
    expect(r.ctx.chain(r.ctx.named("dock"))[1]).toBe(1);
  });
});

describe("the face and the box", () => {
  const HUD: HudStyle = {
    id: "h",
    name: "H",
    origin: "owner",
    idea: "i",
    fonts: { display: "cinzel", text: "baskerville" },
    scale: { subtitle: 3, speaker: 3, choice: 3 },
    colors: {
      subtitle: "#ffffff",
      speaker: "#e0b25a",
      panel: "#10111433",
      choice: "#2a2c33",
      choiceText: "#ffffff",
      accent: "#e0b25a",
    },
    panel: { shape: "none", position: "bottom", width: 0.8 },
    choices: { shape: "plate", layout: "stack" },
  };
  const SKIN = {
    "--display": "Cinzel",
    "--body": "Baskerville",
    "--light": "#fff",
  };

  it("untouched prefs dress nothing", () => {
    expect(dressHud(HUD, BEFORE)).toBe(HUD);
    expect(dressSkin(SKIN, BEFORE)).toBe(SKIN);
  });

  it("the box sets the panel's alpha, and a panel with no shape gets a box to carry it", () => {
    const h = dressHud(HUD, { ...BEFORE, box: 9 });
    expect([h?.colors.panel, h?.panel.shape]).toEqual(["#101114e6", "box"]);
    expect(dressHud(HUD, { ...BEFORE, box: 0 })?.colors.panel).toBe("#10111400");
    expect(dressHud(HUD, { ...BEFORE, box: 9, contrast: "high" })).toBe(HUD);
    expect(dressSkin(SKIN, { ...BEFORE, box: 9 })["--box"]).toBe("0.9");
  });

  it("the plain face replaces both faces in the HUD and in every shell's custom properties", () => {
    expect(dressHud(HUD, { ...BEFORE, plainFont: true })?.fonts).toEqual({
      display: PLAIN_HUD_FONT,
      text: PLAIN_HUD_FONT,
    });
    expect(dressSkin(SKIN, { ...BEFORE, plainFont: true })).toEqual({
      ...SKIN,
      "--display": PLAIN_FACE,
      "--body": PLAIN_FACE,
    });
  });
});
