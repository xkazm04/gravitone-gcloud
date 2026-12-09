"use client";

import { Chat, Film, JUMPS, PAINT_MS, Phone, useDateScene, type Jump } from "@gt/player/date";
import { useState } from "react";

import css from "./proto.module.css";

// The switcher (throwaway, never ships): three directions, one scene, and a bar to put the scene in any state.
const DIRECTIONS = [
  { id: "film", label: "A · Film", sub: "subtitles over the shot, the grade warms" },
  { id: "chat", label: "B · Chat", sub: "a log beside the picture, a mood word" },
  { id: "phone", label: "C · Phone", sub: "a thread on your phone, reactions" },
] as const;
type Dir = (typeof DIRECTIONS)[number]["id"];

export function DateProto() {
  const [dir, setDir] = useState<Dir>("film");
  const scene = useDateScene();
  return (
    <div className={css.page}>
      <nav className={css.tabs}>
        {DIRECTIONS.map((d) => (
          <button key={d.id} type="button" className={css.tab} data-on={d.id === dir || undefined} onClick={() => setDir(d.id)}>
            <b>{d.label}</b>
            <span>{d.sub}</span>
          </button>
        ))}
      </nav>
      <div className={css.jumps}>
        {JUMPS.map((j: Jump) => (
          <button key={j} type="button" className={css.jump} data-on={scene.at === j || undefined} onClick={() => scene.jump(j)}>
            {j}
          </button>
        ))}
        <span className={css.note}>{`paint compressed: Codex 60-140 s → ${PAINT_MS / 1000} s`}</span>
      </div>
      <div className={css.glass}>
        {dir === "film" ? <Film scene={scene} /> : dir === "chat" ? <Chat scene={scene} /> : <Phone scene={scene} />}
      </div>
    </div>
  );
}
