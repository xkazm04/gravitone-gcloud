"use client";

// THE MIX LANE'S EAR (spark audio-control WP3): the plan's clips scheduled on one AudioContext against the muted picture,
// each at its own start on the cut clock, with its level, side and mute live. @gt/ui's useMix starts every layer at the
// same instant and has no per-layer start, head trim or static gain beyond the person's own level, so the lane schedules
// here, on the same arithmetic (@gt/ui audio/mix.ts dbToGain, clampPan, effectiveGains) and the same media-playback rules:
// a failed fetch says its status and path, a decode past the watchdog fails in words, unmounting closes the context.
//
// AN APPROXIMATION, ON PURPOSE. The preview has no loudnorm and no cleanup preset, and its duck is a level step under each
// line (ratio -> dB, attack and release as ramp times), not ffmpeg's sidechain compressor. The rendered remix is the truth;
// this is for hearing timing and balance while a fader moves.

import { useCallback, useEffect, useRef, useState } from "react";

import { clampPan, dbToGain, effectiveGains } from "@gt/ui/components/audio/mix.ts";
import { EAR_WATCHDOG_MS, type EarState } from "@gt/ui/components/audio/useEar.ts";
import type { MixPlan } from "@gt/domain/production.mix";

/** One sound the preview lays: a line, an effect, or the music under them. */
type Voice = { readonly id: string; readonly src: AudioBufferSourceNode; readonly gain: GainNode; readonly pan: StereoPannerNode };
type Live = { readonly startAt: number; readonly from: number; readonly length: number; readonly voices: readonly Voice[] };

export type MixPreview = {
  readonly state: EarState;
  readonly failed: string | null;
  /** Seconds on the cut clock, sampled four times a second. */
  readonly clock: number;
  readonly play: (from: number) => void;
  readonly stop: () => void;
  /** Ids playing alone (a listening aid; not part of the mix record). */
  readonly solo: ReadonlySet<string>;
  readonly setSolo: (id: string, on: boolean) => void;
};

const MUSIC = "music";
const RAMP_S = 0.015;
/** The duck as a level step: a ratio's reduction, halved (a compressor only works on what passes its threshold). */
const duckDb = (ratio: number): number => -10 * Math.log10(Math.max(1, ratio));

function words(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function useMixPreview(plan: MixPlan | undefined, length: number, video: () => HTMLVideoElement | null): MixPreview {
  const ctxRef = useRef<AudioContext | null>(null);
  const buffers = useRef(new Map<string, AudioBuffer>());
  const live = useRef<Live | null>(null);
  const press = useRef(0);
  const planRef = useRef(plan);
  const soloRef = useRef<ReadonlySet<string>>(new Set());
  const [solo, setSoloView] = useState<ReadonlySet<string>>(new Set());
  const [state, setState] = useState<EarState>("idle");
  const [failed, setFailed] = useState<string | null>(null);
  const [clock, setClock] = useState(0);

  const load = useCallback(async (c: AudioContext, href: string): Promise<AudioBuffer> => {
    const have = buffers.current.get(href);
    if (have !== undefined) return have;
    const r = await fetch(href);
    if (!r.ok) throw new Error(`the server answered ${r.status} · ${href.split("?")[0] ?? href}`);
    const buf = await c.decodeAudioData(await r.arrayBuffer());
    buffers.current.set(href, buf);
    return buf;
  }, []);

  const silence = useCallback((): void => {
    const l = live.current;
    live.current = null;
    video()?.pause();
    if (l === null) return;
    for (const v of l.voices) {
      v.src.onended = null;
      // Every voice here was started (a clip wholly before `from` is never made), so stop() holds for each.
      v.src.stop();
      v.src.disconnect();
      v.gain.disconnect();
      v.pan.disconnect();
    }
  }, [video]);

  /** Push the plan's levels, sides and mutes onto what is sounding, and the duck onto the music. */
  const apply = useCallback((): void => {
    const l = live.current;
    const c = ctxRef.current;
    const p = planRef.current;
    if (l === null || c === null || p === undefined) return;
    const now = c.currentTime;
    const stems = [...p.clips.map((x) => ({ id: x.id, muted: x.mute, solo: soloRef.current.has(x.id), levelDb: (x.autoGainDb ?? 0) + x.gainDb, pan: x.pan })), { id: MUSIC, muted: false, solo: soloRef.current.has(MUSIC), levelDb: p.bus.bedDb, pan: 0 }];
    const gains = effectiveGains(stems);
    for (const v of l.voices) {
      const g = gains[v.id] ?? 0;
      v.pan.pan.setTargetAtTime(clampPan(stems.find((s) => s.id === v.id)?.pan ?? 0), now, RAMP_S);
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setTargetAtTime(g, now, RAMP_S);
      if (v.id !== MUSIC || g === 0) continue;
      const low = g * dbToGain(duckDb(p.bus.duck.ratio));
      for (const line of p.clips) {
        if (line.kind !== "line" || line.mute || (gains[line.id] ?? 0) === 0) continue;
        const at = l.startAt + line.startS - l.from;
        const end = at + line.durS;
        if (end <= now) continue;
        v.gain.gain.setTargetAtTime(low, Math.max(now, at), p.bus.duck.attackMs / 3000);
        v.gain.gain.setTargetAtTime(g, Math.max(now, end), p.bus.duck.releaseMs / 3000);
      }
    }
  }, []);

  const stop = useCallback((): void => {
    press.current++;
    silence();
    setState("idle");
  }, [silence]);

  const play = useCallback(
    (from: number): void => {
      const p = planRef.current;
      silence();
      const mine = ++press.current;
      setFailed(null);
      if (p === undefined) return;
      const sounds = [...p.clips.map((x) => ({ id: x.id, href: x.href, startS: x.startS, trimS: x.trimS, durS: x.durS })), ...(p.music === undefined ? [] : [{ id: MUSIC, href: p.music.href, startS: 0, trimS: 0, durS: length }])];
      if (sounds.length === 0) {
        setFailed("nothing here has audio to play yet");
        return;
      }
      if (ctxRef.current === null) ctxRef.current = new AudioContext();
      const c = ctxRef.current;
      setState("loading");
      setClock(from);
      let dog: ReturnType<typeof setTimeout> | null = null;
      const watchdog = new Promise<never>((_, reject) => {
        dog = setTimeout(() => reject(new Error(`no sound after ${EAR_WATCHDOG_MS / 1000} s`)), EAR_WATCHDOG_MS);
      });
      void Promise.race([Promise.all(sounds.map((x) => load(c, x.href))), watchdog])
        .then(async (bufs) => {
          if (press.current !== mine) return;
          await c.resume();
          if (press.current !== mine) return;
          const startAt = c.currentTime + 0.06;
          const voices: Voice[] = [];
          sounds.forEach((x, i) => {
            const buf = bufs[i];
            const into = Math.max(0, from - x.startS);
            const span = Math.min(x.durS, (buf?.duration ?? 0) - x.trimS);
            if (buf === undefined || into >= span) return;
            const src = c.createBufferSource();
            src.buffer = buf;
            const gain = c.createGain();
            gain.gain.value = 0;
            const pan = c.createStereoPanner();
            src.connect(gain).connect(pan).connect(c.destination);
            src.start(startAt + Math.max(0, x.startS - from), x.trimS + into, span - into);
            voices.push({ id: x.id, src, gain, pan });
          });
          live.current = { startAt, from, length, voices };
          apply();
          const v = video();
          if (v !== null) {
            v.currentTime = Math.min(from, Number.isFinite(v.duration) ? v.duration : from);
            void v.play().catch((e: unknown) => setFailed(`picture: ${words(e)}`));
          }
          setState("playing");
          setTimeout(() => {
            if (press.current === mine) stop();
          }, Math.max(0, length - from) * 1000 + 120);
        })
        .catch((e: unknown) => {
          if (press.current !== mine) return;
          setFailed(words(e));
          setState("idle");
        })
        .finally(() => {
          if (dog !== null) clearTimeout(dog);
        });
    },
    [apply, length, load, silence, stop, video],
  );

  // The plan moves under a fader: levels, sides and mutes follow live; a start that moved needs the next press.
  useEffect(() => {
    planRef.current = plan;
    apply();
  }, [plan, apply]);

  useEffect(() => {
    if (state !== "playing") return;
    const t = setInterval(() => {
      const l = live.current;
      const c = ctxRef.current;
      if (l !== null && c !== null) setClock(Math.max(0, Math.min(l.length, l.from + c.currentTime - l.startAt)));
    }, 250);
    return () => clearInterval(t);
  }, [state]);

  // The reaper: every source stopped, the context closed.
  useEffect(() => {
    const holder = ctxRef;
    const presses = press;
    return () => {
      presses.current++;
      silence();
      void holder.current?.close();
      holder.current = null;
    };
  }, [silence]);

  const setSolo = useCallback(
    (id: string, on: boolean): void => {
      const next = new Set(soloRef.current);
      if (on) next.add(id);
      else next.delete(id);
      soloRef.current = next;
      setSoloView(next);
      apply();
    },
    [apply],
  );

  return { state, failed, clock, play, stop, solo, setSolo };
}
