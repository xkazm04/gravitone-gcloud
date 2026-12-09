import type { Prefs } from "@gt/domain/gameSave";
import type { Track } from "@gt/domain/gameStaging";

import type { MediaResolver } from "../media.ts";
import type { BufferLike, ContextLike, GainLike, SourceLike } from "./context.ts";
import { roleLevel } from "../shell/prefs.ts";
import { Fader } from "./fader.ts";
import { fetchBytes, Sounds, type FetchBytes, type Loaded, type SoundKind, type SoundProblem } from "./sounds.ts";

// THE GAME'S MIXER (spark game-engine WP-C), over a context it is handed (./context.ts):
//
//   each music track -> its fade -> duck -> music ─┐
//   each effect -> its gain ---------------> sfx ──┼-> main -> out
//   the voice -> its fade -----------------> voice ┘
//
// MUSIC IS ASKED FOR, NOT STARTED: every screen asks for the track it resolves to (../stage/cues.ts), and the one already
// playing is left untouched, so it runs on across the screens of a place. Another crossfades at equal power; one called
// back while it is still fading out turns round where it stands. A new track loads while the old one plays on.
//
// A SOUND THAT WILL NOT COME IS TOLD, NEVER THROWN: `onProblem`, and the rest plays on. When it was the music, the old
// track still leaves - the last place's music in this one would make it depend on the path taken.
//
// THE BROWSER'S REFUSAL before a gesture is a state, `locked`. The clock stands still then, so music and the voice line
// asked for meanwhile start from their first second at `unlock`; an effect asked for then is dropped, since its moment is
// gone. The same holds while the tab is hidden (`suspended`).
//
// A VOICE PER ROLE (spark game-mechanics WP-4): each take speaks through a fade of its own, which stands at its role's level
// (Prefs.roleVolumes, 0..10, absent = 10) on top of the voice bus, and moves with it while the line plays.

export const MIX = {
  crossfade: 1.6,
  /** Music under a voice, in dB. A first value: to be set by ear. */
  duckDb: -9,
  duckIn: 0.15,
  duckOut: 0.6,
  /** A volume moved, a voice cut: long enough not to click. */
  smooth: 0.04,
  /** An effect that took longer than this to load has missed its moment. */
  sfxLate: 0.75,
  /** Decoded sound kept ready, in bytes: about seven minutes of stereo at 48 kHz. */
  keep: 160 * 1024 * 1024,
} as const;

export type MixerState = "locked" | "running" | "suspended" | "closed";
/** How a voice line finished: to its end, cut short, or never heard. */
export type VoiceEnd = "ended" | "stopped" | "failed";
export type MixerPrefs = Pick<Prefs, "volumes" | "duck" | "roleVolumes">;

export type MixerOptions = {
  readonly context: ContextLike;
  readonly media: MediaResolver;
  readonly prefs: MixerPrefs;
  readonly fetch?: FetchBytes;
  readonly onProblem?: (p: SoundProblem) => void;
  readonly onState?: (s: MixerState) => void;
};

type Playing = { readonly source: SourceLike; readonly fade: Fader };
type Deck = Playing & { readonly track: Track };
type Speaking = { readonly done: (end: VoiceEnd) => void; readonly roleId?: string; playing?: Playing };

const gainOf = (db: number): number => 10 ** (db / 20);
/** A stop time no game reaches: a source told to stop cannot be told not to, only to stop later. */
const NEVER = 1e7;

export class Mixer {
  private readonly ctx: ContextLike;
  private readonly sounds: Sounds;
  private readonly onProblem: (p: SoundProblem) => void;
  private readonly onState: (s: MixerState) => void;
  private readonly duckNode: GainLike;
  private readonly sfxNode: GainLike;
  private readonly voiceNode: GainLike;
  private readonly volumes: Readonly<Record<keyof Prefs["volumes"], Fader>>;
  private readonly duckFade: Fader;
  private prefs: MixerPrefs;
  /** Every track heard now, the leaving ones included, by id. */
  private readonly decks = new Map<string, Deck>();
  private wanted: Track | undefined;
  private speaking: Speaking | undefined;
  /** A voice is up: held between two lines, so the music does not surge in the gap. */
  private voiced = false;
  private held = false;
  /** It ran before the tab was hidden and is on its way back: not `locked`, nothing is asked of the player. */
  private waking = false;
  /** Closing takes the browser a moment; nothing starts in it. */
  private shut = false;
  private told: MixerState;
  /** Files that would not decode, told once each. */
  private readonly broken = new Set<string>();

  constructor(o: MixerOptions) {
    this.ctx = o.context;
    this.prefs = o.prefs;
    this.onProblem = o.onProblem ?? (() => undefined);
    this.onState = o.onState ?? (() => undefined);
    this.sounds = new Sounds(o.context, o.media, o.fetch ?? fetchBytes, MIX.keep);
    const main = o.context.createGain();
    const music = o.context.createGain();
    this.duckNode = o.context.createGain();
    this.sfxNode = o.context.createGain();
    this.voiceNode = o.context.createGain();
    main.connect(o.context.destination);
    for (const bus of [music, this.sfxNode, this.voiceNode]) bus.connect(main);
    this.duckNode.connect(music);
    const v = o.prefs.volumes;
    const fader = (node: GainLike, start: number): Fader => new Fader(o.context, node.gain, start);
    this.volumes = { main: fader(main, v.main), music: fader(music, v.music), sfx: fader(this.sfxNode, v.sfx), voice: fader(this.voiceNode, v.voice) };
    this.duckFade = fader(this.duckNode, 1);
    this.told = this.state();
    o.context.addEventListener("statechange", () => this.tell());
  }

  state(): MixerState {
    if (this.shut || this.ctx.state === "closed") return "closed";
    if (this.held) return "suspended";
    if (this.ctx.state === "running") return "running";
    return this.waking ? "suspended" : "locked";
  }

  setPrefs(prefs: MixerPrefs): void {
    this.prefs = prefs;
    for (const bus of ["main", "music", "sfx", "voice"] as const) this.volumes[bus].go(prefs.volumes[bus], MIX.smooth);
    this.speaking?.playing?.fade.go(roleLevel(prefs, this.speaking.roleId), MIX.smooth);
    this.duck();
  }

  /* ── The clock ────────────────────────────────────────────────────────── */

  /** From a press: the browser lets sound start. Refused, the state stays `locked` and the next press asks again. */
  unlock(): void {
    if (this.held || this.state() === "running" || this.state() === "closed") return;
    this.settle(this.ctx.resume());
  }

  /** The tab is hidden: everything stops where it stands. */
  suspend(): void {
    if (this.held || this.state() === "closed") return;
    this.waking = this.state() === "running" || this.waking;
    this.held = true;
    this.settle(this.ctx.suspend());
    this.tell();
  }

  /** The tab is back: everything goes on from where it stood. */
  resume(): void {
    if (!this.held) return;
    this.held = false;
    if (this.state() !== "closed") this.settle(this.ctx.resume(), () => (this.waking = false));
    this.tell();
  }

  close(): void {
    if (this.state() === "closed") return;
    this.wanted = undefined;
    this.quiet();
    for (const d of this.decks.values()) d.source.stop();
    this.shut = true;
    this.settle(this.ctx.close());
    this.tell();
  }

  /** A refusal needs no words of its own: the context's state says what came of it. */
  private settle(p: Promise<void>, then?: () => void): void {
    const tell = (): void => {
      then?.();
      this.tell();
    };
    p.then(tell, tell);
  }

  private tell(): void {
    const s = this.state();
    if (s === this.told) return;
    this.told = s;
    this.onState(s);
  }

  /* ── Music ────────────────────────────────────────────────────────────── */

  /** The music from here on; undefined for silence. The track already asked for is not touched. */
  music(track: Track | undefined): void {
    if (track?.id === this.wanted?.id || this.state() === "closed") return;
    this.wanted = track;
    if (track === undefined) return this.leave(undefined);
    const on = this.decks.get(track.id);
    if (on !== undefined) return this.bring(on);
    void this.sounds.get(track.blobSha, "track").then((l) => this.arrived(track, l));
  }

  private arrived(track: Track, l: Loaded): void {
    if (this.wanted?.id !== track.id || this.state() === "closed") return;
    if ("problem" in l) {
      // Not wanted any more, so the next screen of the place asks again: a lost connection may be back.
      this.wanted = undefined;
      this.leave(undefined);
      this.report(l.problem);
      return;
    }
    // Asked for, left and asked for again while it loaded: the first answer put it on.
    const on = this.decks.get(track.id) ?? this.deck(track, l.buffer);
    this.bring(on);
  }

  private deck(track: Track, buffer: BufferLike): Deck {
    const { source, gain } = this.source(buffer, this.duckNode);
    const end = Math.min(track.loopTo ?? buffer.duration, buffer.duration);
    const from = track.loopFrom ?? 0;
    source.loop = true;
    // Both ends said: a browser reads a loop end of 0 as "the whole track" and forgets the start with it.
    source.loopStart = from < end ? from : 0;
    source.loopEnd = from < end ? end : buffer.duration;
    const deck: Deck = { track, source, fade: new Fader(this.ctx, gain.gain, 0, "power", gainOf(track.gainDb ?? 0)) };
    this.decks.set(track.id, deck);
    source.addEventListener("ended", () => {
      this.decks.delete(track.id);
      // Called back in the moment it ended: start it again.
      if (this.wanted?.id !== track.id) return;
      this.wanted = undefined;
      this.music(track);
    });
    source.start(this.ctx.currentTime);
    return deck;
  }

  private bring(deck: Deck): void {
    deck.source.stop(this.ctx.currentTime + NEVER);
    deck.fade.go(1, MIX.crossfade);
    this.leave(deck);
  }

  private leave(but: Deck | undefined): void {
    for (const d of this.decks.values()) {
      if (d === but) continue;
      if (d.fade.go(0, MIX.crossfade)) d.source.stop(this.ctx.currentTime + MIX.crossfade);
    }
  }

  /* ── Effects and voice ────────────────────────────────────────────────── */

  sfx(track: Track): void {
    if (this.state() !== "running") return;
    const asked = this.ctx.currentTime;
    void this.sounds.get(track.blobSha, "track").then((l) => {
      if ("problem" in l) return this.report(l.problem);
      if (this.state() !== "running" || this.ctx.currentTime - asked > MIX.sfxLate) return;
      const { source, gain } = this.source(l.buffer, this.sfxNode);
      gain.gain.value = gainOf(track.gainDb ?? 0);
      source.start(this.ctx.currentTime);
    });
  }

  /** Speak a take, at its role's level; the one before it is cut. While `locked` or `suspended` it waits, and so does its
   *  answer. */
  voice(blobSha: string, roleId?: string): Promise<VoiceEnd> {
    this.cut();
    if (this.state() === "closed") return Promise.resolve("stopped");
    return new Promise((done) => {
      const me: Speaking = { done, ...(roleId === undefined ? {} : { roleId }) };
      this.speaking = me;
      void this.sounds.get(blobSha, "voice").then((l) => this.speak(me, l));
    });
  }

  private speak(me: Speaking, l: Loaded): void {
    if (this.speaking !== me) return;
    if ("problem" in l) {
      this.over(me, "failed");
      this.report(l.problem);
      return;
    }
    const { source, gain } = this.source(l.buffer, this.voiceNode);
    me.playing = { source, fade: new Fader(this.ctx, gain.gain, roleLevel(this.prefs, me.roleId)) };
    source.addEventListener("ended", () => {
      if (this.speaking === me) this.over(me, "ended");
    });
    source.start(this.ctx.currentTime);
    this.voiced = true;
    this.duck();
  }

  /** No voice from here on: the one speaking is cut and the music comes back up. */
  quiet(): void {
    this.cut();
    this.voiced = false;
    this.duck();
  }

  private over(me: Speaking, end: VoiceEnd): void {
    this.speaking = undefined;
    this.voiced = false;
    this.duck();
    me.done(end);
  }

  private cut(): void {
    const was = this.speaking;
    if (was === undefined) return;
    this.speaking = undefined;
    was.playing?.fade.go(0, MIX.smooth);
    was.playing?.source.stop(this.ctx.currentTime + MIX.smooth);
    was.done("stopped");
  }

  /** Voices turned down to nothing hold no music down, nor does a role turned down to nothing. */
  private duck(): void {
    const down = this.voiced && this.prefs.duck && this.prefs.volumes.voice > 0 && roleLevel(this.prefs, this.speaking?.roleId) > 0;
    this.duckFade.go(down ? gainOf(MIX.duckDb) : 1, down ? MIX.duckIn : MIX.duckOut);
  }

  /* ── Shared ───────────────────────────────────────────────────────────── */

  /** Fetched and decoded ahead (../stage/preload.ts). A failure here is told when the sound is asked for. */
  async warm(blobSha: string, kind: SoundKind): Promise<void> {
    if (this.state() !== "closed") await this.sounds.get(blobSha, kind);
  }

  /** A source through a gain of its own into a bus, both let go when it ends. */
  private source(buffer: BufferLike, bus: GainLike): { readonly source: SourceLike; readonly gain: GainLike } {
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    source.connect(gain);
    gain.connect(bus);
    source.addEventListener("ended", () => {
      source.disconnect();
      gain.disconnect();
    });
    return { source, gain };
  }

  private report(p: SoundProblem): void {
    if (p.stage === "decode") {
      if (this.broken.has(p.blobSha)) return;
      this.broken.add(p.blobSha);
    }
    this.onProblem(p);
  }
}

/** The part of a `document` that says whether it is seen. */
export interface PageLike {
  readonly hidden: boolean;
  addEventListener(type: "visibilitychange", fn: () => void): void;
  removeEventListener(type: "visibilitychange", fn: () => void): void;
}

/** The mixer stops with its tab and comes back with it. Answers the undo. */
export function followVisibility(mixer: Pick<Mixer, "suspend" | "resume">, doc: PageLike): () => void {
  const follow = (): void => (doc.hidden ? mixer.suspend() : mixer.resume());
  follow();
  doc.addEventListener("visibilitychange", follow);
  return () => doc.removeEventListener("visibilitychange", follow);
}
