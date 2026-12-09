import { describe, expect, it } from "vitest";

import { DEFAULT_PREFS } from "@gt/domain/gameSave";
import type { Track } from "@gt/domain/gameStaging";

import { followVisibility, MIX, Mixer, type MixerPrefs, type MixerState } from "../src/audio/mixer.ts";
import type { SoundProblem } from "../src/audio/sounds.ts";
import { FakeContext, settled } from "./fakeAudio.ts";

// THE MIXER OVER A FAKE CONTEXT (./fakeAudio.ts): the calls made and the gains they add up to at a moment of its clock.
// Nothing here was heard.

const FULL: MixerPrefs = { volumes: { main: 1, music: 1, sfx: 1, voice: 1 }, duck: true };
const DUCKED = 10 ** (MIX.duckDb / 20);
const track = (id: string, extra: Partial<Track> = {}): Track => ({ id, name: id, kind: "music", blobSha: id, seconds: 60, ...extra });
const DOCK = track("dock");
const HALL = track("hall");
const BELL = track("bell", { kind: "sfx" });

function rig(o: { readonly prefs?: MixerPrefs; readonly locked?: boolean } = {}) {
  const ctx = new FakeContext();
  if (o.locked !== true) {
    ctx.gesture = true;
    ctx.state = "running";
  }
  // What each blob holds; a name not here has no address.
  const files = new Map<string, string>([["dock", "dock:60"], ["hall", "hall:60"], ["attic", "attic:60"], ["bell", "bell:2"], ["hello", "hello:3"], ["again", "again:3"], ["torn", "not sound"]]);
  const fetched: string[] = [];
  const gates = new Map<string, Promise<void>>();
  const problems: SoundProblem[] = [];
  const states: MixerState[] = [];
  const mixer = new Mixer({
    context: ctx,
    media: (sha) => (files.has(sha) ? `/m/${sha}` : undefined),
    prefs: o.prefs ?? FULL,
    fetch: async (url) => {
      const sha = url.slice(3);
      fetched.push(sha);
      await gates.get(sha);
      const held = files.get(sha) ?? "";
      if (held === "offline") throw new Error("503");
      return new TextEncoder().encode(held).buffer;
    },
    onProblem: (p) => problems.push(p),
    onState: (s) => states.push(s),
  });
  /** A blob's bytes wait until the answer is called. */
  const hold = (sha: string): (() => void) => {
    let open = (): void => undefined;
    gates.set(sha, new Promise((r) => (open = r)));
    return open;
  };
  return { ctx, mixer, files, fetched, problems, states, hold };
}

const playing = async (r: ReturnType<typeof rig>, t: Track): Promise<void> => {
  r.mixer.music(t);
  await settled();
  r.ctx.pass(MIX.crossfade);
};

describe("music", () => {
  it("the track a place already plays is not touched by its next screen", async () => {
    const r = rig();
    await playing(r, DOCK);
    const on = r.ctx.named("dock");
    const curves = r.ctx.gains.map((g) => g.gain.curves.length);
    r.ctx.pass(20);
    r.mixer.music({ ...DOCK });
    await settled();
    expect(r.ctx.sources).toEqual([on]);
    expect(on.startedAt).toBe(0);
    expect(r.ctx.gains.map((g) => g.gain.curves.length)).toEqual(curves);
    expect(r.fetched).toEqual(["dock"]);
  });

  it("another track crossfades at equal power, and the old one stops at the end of it", async () => {
    const r = rig();
    await playing(r, DOCK);
    r.mixer.music(HALL);
    await settled();
    for (let i = 0; i < 7; i += 1) {
      r.ctx.pass(MIX.crossfade / 8);
      const [a = 0] = r.ctx.chain(r.ctx.named("dock"));
      const [b = 0] = r.ctx.chain(r.ctx.named("hall"));
      expect(a * a + b * b).toBeCloseTo(1, 2);
    }
    expect(r.ctx.on).toEqual(["dock", "hall"]);
    r.ctx.pass(MIX.crossfade / 8 + 0.001);
    expect(r.ctx.on).toEqual(["hall"]);
    expect(r.ctx.chain(r.ctx.named("hall"))[0]).toBeCloseTo(1);
  });

  it("a track called back while it fades out turns round where it stands and plays on", async () => {
    const r = rig();
    await playing(r, DOCK);
    r.mixer.music(HALL);
    await settled();
    r.ctx.pass(MIX.crossfade / 4);
    const before = r.ctx.chain(r.ctx.named("dock"))[0] ?? 0;
    r.mixer.music(DOCK);
    expect(r.ctx.chain(r.ctx.named("dock"))[0]).toBeCloseTo(before, 2);
    r.ctx.pass(MIX.crossfade * 4);
    expect(r.ctx.on).toEqual(["dock"]);
    expect(r.ctx.named("dock").startedAt).toBe(0);
    expect(r.ctx.chain(r.ctx.named("dock"))[0]).toBeCloseTo(1);
  });

  it("the old track plays on while the new one loads, and one left meanwhile never starts", async () => {
    const r = rig();
    await playing(r, DOCK);
    const open = r.hold("hall");
    r.mixer.music(HALL);
    await settled();
    r.ctx.pass(5);
    expect(r.ctx.chain(r.ctx.named("dock"))[0]).toBeCloseTo(1);
    r.mixer.music(track("attic"));
    open();
    await settled();
    expect(r.ctx.on).toEqual(["dock", "attic"]);
  });

  it("asked for, left and asked for again while it loads, it is put on once", async () => {
    const r = rig();
    const open = r.hold("dock");
    r.mixer.music(DOCK);
    r.mixer.music(undefined);
    r.mixer.music({ ...DOCK });
    open();
    await settled();
    expect(r.ctx.on).toEqual(["dock"]);
  });

  it("loops between its points, at its own gain; with none, the whole of it", async () => {
    const r = rig();
    await playing(r, track("dock", { loopFrom: 4, loopTo: 52, gainDb: -6 }));
    expect(r.ctx.named("dock")).toMatchObject({ loop: true, loopStart: 4, loopEnd: 52 });
    expect(r.ctx.chain(r.ctx.named("dock"))[0]).toBeCloseTo(10 ** (-6 / 20));
    await playing(r, track("hall", { loopFrom: 4 }));
    expect(r.ctx.named("hall")).toMatchObject({ loopStart: 4, loopEnd: 60 });
    await playing(r, track("attic"));
    expect(r.ctx.named("attic")).toMatchObject({ loopStart: 0, loopEnd: 60 });
  });

  it("silence fades the track out", async () => {
    const r = rig();
    await playing(r, DOCK);
    r.mixer.music(undefined);
    r.ctx.pass(MIX.crossfade + 0.001);
    expect(r.ctx.on).toEqual([]);
  });
});

describe("voice", () => {
  it("ducks the music while it speaks and lets it back up after; effects are not ducked", async () => {
    const r = rig();
    await playing(r, DOCK);
    const end = r.mixer.voice("hello");
    await settled();
    r.mixer.sfx(BELL);
    await settled();
    r.ctx.pass(MIX.duckIn);
    // Its own fade, the duck, the music volume, the main volume.
    expect(r.ctx.chain(r.ctx.named("dock"))).toEqual([1, expect.closeTo(DUCKED, 4), 1, 1]);
    expect(r.ctx.chain(r.ctx.named("bell"))).toEqual([1, 1, 1]);
    r.ctx.pass(3);
    expect(await end).toBe("ended");
    r.ctx.pass(MIX.duckOut);
    expect(r.ctx.chain(r.ctx.named("dock"))[1]).toBeCloseTo(1);
  });

  it("the next line cuts the one before, and the music stays down between them", async () => {
    const r = rig();
    await playing(r, DOCK);
    const first = r.mixer.voice("hello");
    await settled();
    r.ctx.pass(1);
    const open = r.hold("again");
    const second = r.mixer.voice("again");
    expect(await first).toBe("stopped");
    r.ctx.pass(0.3);
    expect(r.ctx.on).toEqual(["dock"]);
    expect(r.ctx.chain(r.ctx.named("dock"))[1]).toBeCloseTo(DUCKED);
    open();
    await settled();
    r.mixer.quiet();
    expect(await second).toBe("stopped");
    r.ctx.pass(MIX.duckOut);
    expect(r.ctx.chain(r.ctx.named("dock"))[1]).toBeCloseTo(1);
    expect(r.ctx.on).toEqual(["dock"]);
  });

  it.each([["ducking is off", { ...FULL, duck: false }], ["voices are turned off", { ...FULL, volumes: { ...FULL.volumes, voice: 0 } }]] as const)("holds no music down when %s", async (_why, prefs) => {
    const r = rig({ prefs });
    await playing(r, DOCK);
    void r.mixer.voice("hello");
    await settled();
    r.ctx.pass(1);
    expect(r.ctx.chain(r.ctx.named("dock"))[1]).toBe(1);
  });
});

describe("preferences", () => {
  it("each volume is its own gain, set from the start and moved while it plays", async () => {
    const r = rig({ prefs: DEFAULT_PREFS });
    await playing(r, DOCK);
    expect(r.ctx.chain(r.ctx.named("dock"))).toEqual([1, 1, 0.7, 1]);
    void r.mixer.voice("hello");
    await settled();
    r.mixer.setPrefs({ duck: false, volumes: { main: 0.5, music: 0.2, sfx: 0.3, voice: 0.4 } });
    r.ctx.pass(MIX.duckOut);
    for (const [i, v] of [1, 1, 0.2, 0.5].entries()) expect(r.ctx.chain(r.ctx.named("dock"))[i]).toBeCloseTo(v);
    expect(r.ctx.chain(r.ctx.named("hello"))[1]).toBeCloseTo(0.4);
  });
});

describe("a sound that will not come", () => {
  it("a voice that will not decode is told, answers `failed`, and leaves the music and the next line playing", async () => {
    const r = rig();
    await playing(r, DOCK);
    expect(await r.mixer.voice("torn")).toBe("failed");
    expect(r.problems).toEqual([{ blobSha: "torn", kind: "voice", stage: "decode", message: "EncodingError: unable to decode audio data" }]);
    r.ctx.pass(MIX.duckOut);
    expect(r.ctx.chain(r.ctx.named("dock"))).toEqual([1, 1, 1, 1]);
    void r.mixer.voice("hello");
    await settled();
    expect(r.ctx.on).toEqual(["dock", "hello"]);
    // Told once, and not fetched again: the file will not get better.
    expect(await r.mixer.voice("torn")).toBe("failed");
    expect(r.problems).toHaveLength(1);
    expect(r.fetched.filter((x) => x === "torn")).toHaveLength(1);
  });

  it("music that will not come leaves silence, not the last place's track, and the voice speaks on", async () => {
    const r = rig();
    await playing(r, DOCK);
    void r.mixer.voice("hello");
    await settled();
    r.mixer.music(track("torn"));
    await settled();
    r.ctx.pass(MIX.crossfade + 0.001);
    expect(r.ctx.on).toEqual(["hello"]);
    expect(r.problems.map((p) => [p.blobSha, p.stage])).toEqual([["torn", "decode"]]);
  });

  it("a lost connection is tried again by the place's next screen; bytes not in the build are said so", async () => {
    const r = rig();
    r.files.set("dock", "offline");
    r.mixer.music(DOCK);
    await settled();
    r.files.set("dock", "dock:60");
    r.mixer.music(DOCK);
    await settled();
    expect(r.ctx.on).toEqual(["dock"]);
    r.mixer.sfx(track("nowhere", { kind: "sfx" }));
    await settled();
    expect(r.problems.map((p) => [p.blobSha, p.stage])).toEqual([["dock", "load"], ["nowhere", "absent"]]);
  });

  it("an effect that loads too late is dropped", async () => {
    const r = rig();
    const open = r.hold("bell");
    r.mixer.sfx(BELL);
    r.ctx.pass(MIX.sfxLate + 0.1);
    open();
    await settled();
    expect(r.ctx.on).toEqual([]);
  });

  it("a sound fetched ahead is not fetched again, and a failure ahead is told only when it is asked for", async () => {
    const r = rig();
    await r.mixer.warm("hello", "voice");
    await r.mixer.warm("torn", "voice");
    expect(r.problems).toEqual([]);
    void r.mixer.voice("hello");
    await settled();
    expect(r.ctx.on).toEqual(["hello"]);
    expect(r.fetched).toEqual(["hello", "torn"]);
    expect(await r.mixer.voice("torn")).toBe("failed");
    expect(r.problems).toHaveLength(1);
  });
});

describe("the clock", () => {
  it("before a gesture it is locked, no error: music and voice wait for the press, an effect does not", async () => {
    const r = rig({ locked: true });
    expect(r.mixer.state()).toBe("locked");
    r.mixer.music(DOCK);
    r.mixer.sfx(BELL);
    void r.mixer.voice("hello");
    r.mixer.unlock();
    await settled();
    expect(r.mixer.state()).toBe("locked");
    expect(r.problems).toEqual([]);
    r.ctx.gesture = true;
    r.mixer.unlock();
    await settled();
    expect(r.states).toEqual(["running"]);
    expect(r.ctx.on).toEqual(["dock", "hello"]);
    expect(r.ctx.named("dock").startedAt).toBe(0);
  });

  it("a hidden tab stops everything where it stands, and shown again it goes on from there", async () => {
    const r = rig();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const undo = followVisibility(r.mixer, doc);
    await playing(r, DOCK);
    const at = r.ctx.currentTime;
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    r.mixer.sfx(BELL);
    await settled();
    r.ctx.pass(30);
    expect([r.mixer.state(), r.ctx.currentTime]).toEqual(["suspended", at]);
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    await settled();
    expect(r.states).toEqual(["suspended", "running"]);
    expect(r.ctx.on).toEqual(["dock"]);
    // The browser does not let it come back: now it is the player's press that is wanted.
    r.mixer.suspend();
    r.ctx.gesture = false;
    r.mixer.resume();
    await settled();
    expect(r.mixer.state()).toBe("locked");
    r.ctx.gesture = true;
    r.mixer.unlock();
    await settled();
    undo();
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(r.mixer.state()).toBe("running");
  });

  it("hidden before any gesture, it comes back locked", async () => {
    const r = rig({ locked: true });
    r.mixer.suspend();
    r.mixer.resume();
    expect(r.mixer.state()).toBe("locked");
    await settled();
    expect(r.states).toEqual(["suspended", "locked"]);
  });

  it("closed, it starts nothing more", async () => {
    const r = rig();
    await playing(r, DOCK);
    const line = r.mixer.voice("hello");
    r.mixer.close();
    expect(await line).toBe("stopped");
    r.mixer.music(HALL);
    expect(await r.mixer.voice("again")).toBe("stopped");
    await settled();
    expect(r.states).toEqual(["closed"]);
    expect(r.ctx.sources.map((s) => s.buffer?.name)).toEqual(["dock"]);
  });
});
