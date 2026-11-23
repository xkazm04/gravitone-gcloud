"use client";

// THE PLAY-THROUGH (spark games S2 WP6b): the game from its start screen, one screen at a time, as a player meets it -
// the picture large, what happens, the lines in order, and the choices the flags leave open; an ending ends the walk
// with its kind and a way back to the start. The flag state on arrival sits beside it, and the path walked under it
// as pictures, each a step to go back to. The walk is pure (@gt/domain/gamePlay); this holds it, the one key map's
// `gameplay` rows, and one audio element for the takes.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";
import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";

import { back, changedFlags, choose, hereOf, offered, startWalk, type Walk } from "@gt/domain/gamePlay";

import { roman } from "../_room/words.ts";
import { Choices, EndingBanner, FlagPanel, Lines, PathStrip } from "./PlayParts.tsx";
import type { PlayView } from "./playView.ts";
import p from "./play.module.css";

const NINE = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export function Play({ view }: { readonly view: PlayView }) {
  const router = useRouter();
  const screens = useMemo(() => new Map(view.screens.map((s) => [s.id, s])), [view]);
  const first = useMemo(() => startWalk(view), [view]);
  const [walk, setWalk] = useState<Walk>(first ?? []);
  const [playing, setPlaying] = useState<string | null>(null);
  const [unheard, setUnheard] = useState<ReadonlySet<string>>(new Set());
  const audio = useRef<HTMLAudioElement | null>(null);
  const roomHref = `/games/${encodeURIComponent(view.slug)}`;

  const here = hereOf(walk);
  const s = here === undefined ? undefined : screens.get(here.screen);
  const open = s === undefined || here === undefined ? [] : offered(s, here.flags);
  const changed = useMemo(() => changedFlags(walk), [walk]);

  const stop = useCallback((): void => {
    audio.current?.pause();
    setPlaying(null);
  }, []);
  const go = useCallback(
    (next: Walk): void => {
      stop();
      setWalk(next);
    },
    [stop],
  );
  const take = (id: string): void => go(choose(view, walk, id));
  const restart = (): void => go(first ?? []);

  // A take plays alone; the next line with a take follows it, so a screen's lines play through in order.
  const play = (lineId: string): void => {
    const el = audio.current;
    const line = s?.lines.find((l) => l.id === lineId);
    if (el === null || line?.take === undefined) return;
    if (playing === lineId) {
      stop();
      return;
    }
    el.src = line.take;
    setPlaying(lineId);
    void el.play().catch(() => {
      setUnheard((u) => new Set(u).add(lineId));
      setPlaying(null);
    });
  };
  useEffect(() => {
    const el = audio.current;
    if (el === null) return;
    const ended = (): void => {
      const lines = s?.lines ?? [];
      const at = lines.findIndex((l) => l.id === playing);
      const next = lines.slice(at + 1).find((l) => l.take !== undefined && !unheard.has(l.id));
      if (next?.take === undefined) setPlaying(null);
      else {
        el.src = next.take;
        setPlaying(next.id);
        void el.play().catch(() => setPlaying(null));
      }
    };
    const failed = (): void => {
      if (playing !== null) setUnheard((u) => new Set(u).add(playing));
      setPlaying(null);
    };
    el.addEventListener("ended", ended);
    el.addEventListener("error", failed);
    return () => {
      el.removeEventListener("ended", ended);
      el.removeEventListener("error", failed);
    };
  }, [s, playing, unheard]);

  useKeys("gameplay", {
    choose: ({ index }) => {
      const c = open[index];
      if (c === undefined) return false;
      take(c.id);
    },
    back: () => (walk.length > 1 ? go(back(walk)) : false),
    restart: () => restart(),
    room: () => router.push(roomHref),
  });

  if (s === undefined || here === undefined) {
    return (
      <div className={p.desk}>
        <div className={p.none}>
          <span className={p.noneText}>{view.screens.length === 0 ? "no screens yet" : "no start screen"}</span>
          <Link className={p.toRoom} href={roomHref} prefetch={false}>
            {view.title}
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className={p.desk}>
      <header className={p.bar}>
        <Link className={p.toRoom} href={roomHref} prefetch={false}>
          ← {view.title}
        </Link>
        <span className={p.where}>
          {s.id} · act {roman(s.act)} · beat {s.beat + 1} of {view.longest} · step {walk.length}
        </span>
        {view.owner !== undefined && <span className={p.owner}>on {view.owner}</span>}
        <button type="button" className={p.barBtn} onClick={() => go(back(walk))} disabled={walk.length < 2}>
          back
        </button>
        <button type="button" className={p.barBtn} onClick={restart} disabled={walk.length < 2}>
          start again
        </button>
      </header>
      <div className={p.stage}>
        <div className={p.left}>
        <figure key={`pic-${walk.length}-${s.id}`} className={p.picture}>
          {s.picture !== undefined ? <Plate src={s.picture} alt={s.title} width={1280} className={p.pictureImg} /> : <PlateMissing label={`${s.title}, ${s.drawn ? view.elsewhere : "not drawn"}`} className={p.pictureImg} />}
          {!s.drawn || s.picture === undefined ? <figcaption className={p.absent}>{s.drawn ? view.elsewhere : "not drawn"}</figcaption> : null}
        </figure>
          <PathStrip walk={walk} screens={screens} elsewhere={view.elsewhere} onJump={(at) => go(walk.slice(0, at + 1))} />
        </div>
        <section key={`text-${walk.length}-${s.id}`} className={p.text} aria-live="polite">
          <span className={p.place}>{s.place}</span>
          <h1 className={p.title}>{s.title}</h1>
          <p className={p.happens}>{s.happens}</p>
          <Lines lines={s.lines} playing={playing} onPlay={play} unheard={unheard} />
          {s.ending !== undefined ? <EndingBanner ending={s.ending} onRestart={restart} /> : s.choices.length === 0 ? <span className={p.deadEnd}>no choices and no ending</span> : <Choices choices={s.choices} state={here.flags} onChoose={take} />}
        </section>
        <aside className={p.side}>{view.flags.length > 0 && <FlagPanel flags={view.flags} state={here.flags} changed={changed} />}</aside>
      </div>
      <footer className={p.keys}>
        <Keycaps mode="gameplay" label="Play keys" only={{ choice: NINE.slice(0, Math.min(9, open.length)) }} />
      </footer>
      <audio ref={audio} preload="none" hidden />
    </div>
  );
}
