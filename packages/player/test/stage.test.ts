import { describe, expect, it } from "vitest";

import type { Game, Line, Screen } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { hereOf, type Step } from "@gt/domain/gamePlay";
import { back, choose, startPlay, type Play } from "@gt/domain/gameRun";
import { DEFAULT_PREFS } from "@gt/domain/gameSave";
import type { Track } from "@gt/domain/gameStaging";

import { MIX, Mixer } from "../src/audio/mixer.ts";
import { cuesFor, lineCues, reducedMotion, type How, type ScreenCues } from "../src/stage/cues.ts";
import { preloadFrom } from "../src/stage/preload.ts";
import { FakeContext, settled } from "./fakeAudio.ts";

// THE STAGE'S DECISIONS (src/stage), over one small game: two screens of the dock, then the hall by one road or the other.
// The music is also walked through the mixer over the fake context. Nothing here was heard.

const AT = "2026-12-08T10:00:00.000Z";
const SHA = (c: string): string => c.repeat(64);
const track = (id: string, kind: Track["kind"], c: string): Track => ({ id, name: id, kind, blobSha: SHA(c), seconds: 60 });
const line = (id: string, take?: string, extra: Partial<Line> = {}): Line => ({ id, roleId: "narrator", text: `Line ${id}.`, takes: take === undefined ? [] : [{ id: "t1", blobSha: SHA(take), voiceId: "v", chars: 6, at: AT }], ...extra });
const picture = (...cs: string[]): NonNullable<Screen["image"]> => ({ variants: cs.map((c, i) => ({ id: `v${i + 1}`, blobSha: SHA(c), prompt: "p", refs: [], at: AT })) });
const screen = (id: string, locationId: string, extra: Partial<Screen>): Screen => ({ id, title: id, happens: `On ${id}.`, locationId, roleIds: [], lines: [], choices: [], ...extra });

const GAME: Game = {
  slug: "ferry",
  title: "Ferry",
  concepts: [],
  start: "s-1",
  flags: [{ name: "brave", type: "bool", initial: false }],
  roles: [],
  locations: [{ id: "dock", name: "Dock", card: "Wet.", music: "tide", weather: "rain" }, { id: "hall", name: "Hall", card: "Long.", music: "waltz" }],
  tracks: [track("tide", "music", "1"), track("waltz", "music", "2"), track("bell", "sfx", "3")],
  screens: [
    screen("s-1", "dock", { choices: [{ id: "wait", label: "Wait", to: "s-2" }, { id: "run", label: "Run", to: "s-3", sets: [{ flag: "brave", op: "set", value: true }] }, { id: "swim", label: "Swim", to: "s-4", when: { flag: "brave", op: "eq", value: true } }], staging: { enter: "dissolve" } }),
    screen("s-2", "dock", { choices: [{ id: "in", label: "Go in", to: "s-3" }], lines: [line("a", "a")], image: { ...picture("b", "c"), picked: "v2" } }),
    screen("s-3", "hall", {
      staging: { enter: "wipe", motion: "push-in", mood: "danger", weather: "dust", sfx: "bell" },
      lines: [line("bold", "d", { when: { flag: "brave", op: "eq", value: true } }), line("shy", "e", { when: { flag: "brave", op: "eq", value: false }, beat: "shake", sfx: "bell" })],
      image: picture("f"),
      next: [{ id: "on", to: "s-4" }],
    }),
    screen("s-4", "hall", { staging: { music: "none", sfx: "tide" }, lines: [line("mute"), line("last", "9")], ending: { kind: "good", name: "Out" } }),
  ],
  createdAt: AT,
  updatedAt: AT,
};

const must = <T>(x: T | undefined): T => {
  if (x === undefined) throw new Error("nothing here");
  return x;
};
const start = must(startPlay(GAME));
const here = (p: Play): Step => must(hereOf(p.walk));
const walked = (...picks: string[]): Play => picks.reduce((p, c) => choose(GAME, p, c), start);
const HOWS: readonly How[] = ["play", "back", "skip", "load"];

it("the game under test passes the door", () => {
  expect(parseGame(GAME).ok).toBe(true);
});

describe("cuesFor", () => {
  it("on a walk: the screen's staging, its place's music and weather where it says nothing", () => {
    const wait = walked("wait");
    expect(cuesFor(GAME, here(start), here(wait), "play")).toEqual({ music: GAME.tracks?.[0], weather: "rain", mood: "none", motion: "still", enter: "cut" });
    const hall = choose(GAME, wait, "in");
    expect(cuesFor(GAME, here(wait), here(hall), "play")).toEqual({ music: GAME.tracks?.[1], weather: "dust", mood: "danger", motion: "push-in", enter: "wipe", sfx: GAME.tracks?.[2] });
  });

  it("back, skip and load cut to the picture and fire no effect; what belongs to the screen is the same", () => {
    const hall = walked("wait", "in");
    const { enter: _e, sfx: _s, ...state } = cuesFor(GAME, here(walked("wait")), here(hall), "play");
    for (const how of ["back", "skip", "load"] as const) expect(cuesFor(GAME, undefined, here(hall), how)).toEqual({ ...state, enter: "cut" });
  });

  it("the music of a screen is one, by whichever road and in whichever way it is reached", () => {
    for (const p of [walked("wait", "in"), walked("run")]) for (const how of HOWS) for (const reduced of [false, true]) expect(cuesFor(GAME, undefined, here(p), how, reduced).music?.id).toBe("waltz");
    const returned = back(GAME, walked("wait", "in"));
    expect(cuesFor(GAME, here(walked("wait", "in")), here(returned), "back").music).toEqual(cuesFor(GAME, here(start), here(walked("wait")), "play").music);
  });

  it("reduced motion stills the camera and the weather and cuts; the mood and the effect stay", () => {
    expect(cuesFor(GAME, here(start), here(walked("run")), "play", true)).toEqual({ music: GAME.tracks?.[1], weather: "none", mood: "danger", motion: "still", enter: "cut", sfx: GAME.tracks?.[2] });
  });

  it("a screen's `none` is silence, and an effect named where a piece of music is meant plays nothing", () => {
    const cues = cuesFor(GAME, undefined, { screen: "s-4", flags: {} }, "play");
    expect(cues.music).toBeUndefined();
    expect(cues.sfx).toBeUndefined();
  });

  it("the first screen has nothing to dissolve from; a fade comes from black", () => {
    expect(cuesFor(GAME, undefined, here(start), "play").enter).toBe("cut");
    expect(cuesFor(GAME, here(walked("wait")), here(start), "play").enter).toBe("dissolve");
    const faded: Game = { ...GAME, screens: GAME.screens.map((s) => (s.id === "s-1" ? { ...s, staging: { enter: "fade" } } : s)) };
    expect(cuesFor(faded, undefined, here(start), "play").enter).toBe("fade");
  });
});

describe("lineCues", () => {
  const shy = must(GAME.screens[2]?.lines[1]);
  it("a beat and an effect fire in play, and not on back, skip or load; reduced motion drops only the beat", () => {
    expect(lineCues(GAME, shy, "play")).toEqual({ beat: "shake", sfx: GAME.tracks?.[2] });
    for (const how of ["back", "skip", "load"] as const) expect(lineCues(GAME, shy, how)).toEqual({});
    expect(lineCues(GAME, shy, "play", true)).toEqual({ sfx: GAME.tracks?.[2] });
  });
});

it("reducedMotion: the player's word, else the device's", () => {
  expect((["system", "full", "reduced"] as const).map((motion) => [reducedMotion({ motion }, true), reducedMotion({ motion }, false)])).toEqual([[true, false], [false, false], [true, true]]);
});

describe("preloadFrom", () => {
  it("the picture and the first voice behind each open choice, under the flags that choice writes; none behind a closed one", () => {
    // `run` writes `brave`, so the hall speaks its bold line; `swim` is closed, so s-4 waits.
    expect(preloadFrom(GAME, start)).toEqual({ pictures: [SHA("c"), SHA("f")], voices: [SHA("a"), SHA("d")] });
    expect(preloadFrom(GAME, walked("wait"))).toEqual({ pictures: [SHA("f")], voices: [SHA("e")] });
  });

  it("behind the route when no choice is open; nothing behind an ending", () => {
    const hall = walked("run");
    expect(preloadFrom(GAME, hall)).toEqual({ pictures: [], voices: [SHA("9")] });
    expect(preloadFrom(GAME, { walk: [{ screen: "s-4", flags: {} }] })).toEqual({ pictures: [], voices: [] });
  });

  it("the take a line plays is its active one", () => {
    const two = line("a", "a", { active: "t0", takes: [{ id: "t0", blobSha: SHA("7"), voiceId: "v", chars: 6, at: AT }, { id: "t1", blobSha: SHA("a"), voiceId: "v", chars: 6, at: AT }] });
    const g: Game = { ...GAME, screens: GAME.screens.map((s) => (s.id === "s-2" ? { ...s, lines: [two] } : s)) };
    expect(preloadFrom(g, start).voices[0]).toBe(SHA("7"));
  });
});

describe("the stage's music through the mixer", () => {
  const names: Readonly<Record<string, string>> = { [SHA("1")]: "tide", [SHA("2")]: "waltz", [SHA("3")]: "bell" };
  async function theatre() {
    const ctx = new FakeContext();
    ctx.gesture = true;
    ctx.state = "running";
    const mixer = new Mixer({ context: ctx, media: (sha) => names[sha], prefs: DEFAULT_PREFS, fetch: (name) => Promise.resolve(new TextEncoder().encode(`${name}:60`).buffer) });
    const show = async (c: ScreenCues): Promise<void> => {
      mixer.music(c.music);
      if (c.sfx !== undefined) mixer.sfx(c.sfx);
      await settled();
      ctx.pass(MIX.crossfade + 0.001);
    };
    return { ctx, show };
  }

  it("runs unbroken across two screens of one place", async () => {
    const { ctx, show } = await theatre();
    await show(cuesFor(GAME, undefined, here(start), "play"));
    await show(cuesFor(GAME, here(start), here(walked("wait")), "play"));
    expect(ctx.on).toEqual(["tide"]);
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.named("tide").startedAt).toBe(0);
  });

  it("back to a place, and a save loaded there, sound what walking there sounds", async () => {
    const hall = walked("wait", "in");
    const there = back(GAME, hall);
    const walkedIn = await theatre();
    await walkedIn.show(cuesFor(GAME, here(start), here(walked("wait")), "play"));
    const returned = await theatre();
    await returned.show(cuesFor(GAME, undefined, here(hall), "load"));
    await returned.show(cuesFor(GAME, here(hall), here(there), "back"));
    const loaded = await theatre();
    await loaded.show(cuesFor(GAME, undefined, here(there), "load"));
    expect([walkedIn.ctx.on, returned.ctx.on, loaded.ctx.on]).toEqual([["tide"], ["tide"], ["tide"]]);
  });

  it("an effect sounds on a walk, and on back, skip and load it does not", async () => {
    const heard = async (how: How): Promise<readonly string[]> => {
      const { ctx, show } = await theatre();
      await show(cuesFor(GAME, here(start), here(walked("run")), how));
      return ctx.on;
    };
    expect(await Promise.all(HOWS.map(heard))).toEqual([["waltz", "bell"], ["waltz"], ["waltz"], ["waltz"]]);
  });
});
