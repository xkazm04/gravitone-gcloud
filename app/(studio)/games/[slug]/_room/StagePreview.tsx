"use client";

// THE SCREEN BEING STAGED, as the player draws it (spark game-engine WP-E): @gt/player's own Stage over its own cues, so what the owner
// sees here is what plays. `again` plays the way in from the picture a player comes from: a dissolve out of the same
// picture shows nothing.
import { useEffect, useState, useSyncExternalStore } from "react";

import type { Game, Screen } from "@gt/domain/game";
import type { LineBeat } from "@gt/domain/gameStaging";
import { Stage } from "@gt/player/components/Stage.tsx";
import { cuesFor, type ScreenCues } from "@gt/player/stage/cues";

import { Picture } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import k from "./staging.module.css";

const REDUCED = "(prefers-reduced-motion: reduce)";
const onReduced = (fn: () => void): (() => void) => {
  const q = window.matchMedia(REDUCED);
  q.addEventListener("change", fn);
  return () => q.removeEventListener("change", fn);
};

/** How long the picture before stands before the way in plays over it. */
const LEAD_MS = 450;
const STILL: ScreenCues = { weather: "none", mood: "none", motion: "still", enter: "cut" };
const step = (screen: string) => ({ screen, flags: {} });

export type Fired = { readonly n: number; readonly beat?: LineBeat };

export function StagePreview({ game, screen: s, again, fired }: { readonly game: Game; readonly screen: Screen; /** One more for each press that plays the way in. */ readonly again: number; readonly fired: Fired }) {
  const { m, picture } = useRoom();
  const reduced = useSyncExternalStore(onReduced, () => window.matchMedia(REDUCED).matches, () => false);
  const [played, setPlayed] = useState(0);
  const before = m.inbound.get(s.id)?.[0]?.from;
  const led = again !== played && before !== undefined;
  useEffect(() => {
    if (again === played) return;
    const t = setTimeout(() => setPlayed(again), LEAD_MS);
    return () => clearTimeout(t);
  }, [again, played]);
  const pic = picture(led ? before : s.id);
  const cues = led ? STILL : cuesFor(game, before === undefined ? undefined : step(before), step(s.id), "play", reduced);
  const src = pic?.url;
  return (
    <div className={k.stage} data-role="stage-preview" data-enter={cues.enter} data-motion={cues.motion} data-mood={cues.mood} data-weather={cues.weather}>
      {src === undefined ? <Picture pic={pic} width={1280} alt={s.title} note /> : <Stage picture={`${src}&w=1280`} alt={s.title} cues={cues} beat={reduced ? undefined : fired.beat} arrived={played * 2 + (led ? 1 : 0)} moved={fired.n} paused={false} />}
    </div>
  );
}
