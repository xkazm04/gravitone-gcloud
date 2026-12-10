"use client";

// ONE TRANSPORT FOR THE BOARD (v1 app/playground/shared/transport.ts: one <audio> for the whole
// lab, one take at a time). A card's play is a request to this element; pressing another card's
// play moves the one element to it, so two takes never sound at once. The registry's
// media-playback rules it keeps: a play that never reaches `playing` within the watchdog is a
// failure in words (transport-contract), the element's own error code is the message, and
// unmounting pauses and releases the source (media-resource-lifecycle).
//
// THE PLAYHEAD IS READABLE (L72): `position()` is the element's own second, and a play may start
// `from` a second - the hunt's audition carries the second the last take was at onto the next, the
// same moment of two briefs back to back (v1 app/playground/shared/transport.ts `play(id, from)`).
// A second the next take does not have starts it from its top rather than at its silent end.
import { useEffect, useRef, useState } from "react";

import { mediaErrorWords, PLAY_WATCHDOG_MS } from "@gt/ui/components/audio/AudioPreview.tsx";

export type Transport = {
  /** The take the element is on: loading or sounding. */
  readonly playing: string | null;
  /** The take that was asked for (or stalled mid-play) and is not sounding yet; null once it sounds, stops or fails. */
  readonly loading: string | null;
  /** `volume` (0..1) is the take's level against its row; a play that omits it sounds at 1. */
  readonly toggle: (id: string, src: string, from?: number, volume?: number) => void;
  /** The playing take's second, or 0 when nothing plays. */
  readonly position: () => number;
};

export function useTransport(onFail: (words: string) => void): Transport {
  const el = useRef<HTMLAudioElement | null>(null);
  const dog = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A play is in flight: the `pause` the switch itself raises is not the listener's stop.
  const asked = useRef(false);
  // Which play is current: a superseded play's rejection is not this one's failure.
  const gen = useRef(0);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  // The take the element is on, for the listeners (which outlive a render).
  const at = useRef<string | null>(null);
  const fail = useRef(onFail);
  useEffect(() => {
    fail.current = onFail;
  });

  useEffect(() => {
    const a = new Audio();
    a.preload = "none";
    el.current = a;
    const calm = (): void => {
      asked.current = false;
      if (dog.current !== null) clearTimeout(dog.current);
      dog.current = null;
    };
    const stop = (): void => {
      setLoading(null);
      if (!asked.current) setPlaying(null);
    };
    const sounding = (): void => {
      calm();
      setLoading(null);
    };
    // The element ran dry mid-play (waiting) or the fetch stopped (stalled): loading again.
    const dry = (): void => {
      if (at.current !== null && !a.paused) setLoading(at.current);
    };
    const err = (): void => {
      calm();
      stop();
      fail.current(mediaErrorWords(a.error?.code, a.src));
    };
    a.addEventListener("playing", sounding);
    a.addEventListener("waiting", dry);
    a.addEventListener("stalled", dry);
    a.addEventListener("pause", stop);
    a.addEventListener("ended", stop);
    a.addEventListener("error", err);
    return () => {
      calm();
      a.removeEventListener("playing", sounding);
      a.removeEventListener("waiting", dry);
      a.removeEventListener("stalled", dry);
      a.removeEventListener("pause", stop);
      a.removeEventListener("ended", stop);
      a.removeEventListener("error", err);
      a.pause();
      a.removeAttribute("src");
      a.load();
      el.current = null;
    };
  }, []);

  const toggle = (id: string, src: string, from = 0, volume = 1): void => {
    const a = el.current;
    if (a === null) return;
    if (playing === id && !a.paused) {
      // A stop - also one pressed while the take is still loading. The play in flight then
      // rejects (AbortError: interrupted by a call to pause()); that rejection is this stop's
      // own, not a failure, so it is superseded here, and the watchdog goes with it.
      ++gen.current;
      asked.current = false;
      setLoading(null);
      if (dog.current !== null) clearTimeout(dog.current);
      dog.current = null;
      a.pause();
      return;
    }
    const mine = ++gen.current;
    asked.current = true;
    a.pause();
    a.src = src;
    a.volume = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1;
    if (from > 0) {
      const at = (): void => {
        if (mine === gen.current) a.currentTime = Number.isFinite(a.duration) && from >= a.duration - 0.05 ? 0 : from;
      };
      a.addEventListener("loadedmetadata", at, { once: true });
    }
    at.current = id;
    setPlaying(id);
    setLoading(id);
    if (dog.current !== null) clearTimeout(dog.current);
    dog.current = setTimeout(() => {
      asked.current = false;
      setPlaying(null);
      setLoading(null);
      fail.current(`no answer from the player after ${PLAY_WATCHDOG_MS / 1000} s · ${src}`);
    }, PLAY_WATCHDOG_MS);
    a.play().catch((e: unknown) => {
      if (mine !== gen.current) return;
      asked.current = false;
      if (dog.current !== null) clearTimeout(dog.current);
      setPlaying(null);
      setLoading(null);
      fail.current(e instanceof Error ? `${e.name} · ${e.message}` : String(e));
    });
  };

  const position = (): number => {
    const a = el.current;
    return a === null || playing === null ? 0 : a.currentTime;
  };

  return { playing, loading, toggle, position };
}
