"use client";

import { Chat, JUMPS, PAINT_MS, useDateScene, type Jump } from "@gt/player/date";

import css from "./proto.module.css";

// The state bar (throwaway, never ships): one scene, put in any state a reviewer wants to judge.
export function DateProto() {
  const scene = useDateScene();
  return (
    <div className={css.page}>
      <div className={css.jumps}>
        {JUMPS.map((j: Jump) => (
          <button key={j} type="button" className={css.jump} data-on={scene.at === j || undefined} onClick={() => scene.jump(j)}>
            {j}
          </button>
        ))}
        <span className={css.note}>{`paint compressed: Codex 46-66 s measured → ${PAINT_MS / 1000} s`}</span>
      </div>
      <div className={css.glass}>
        <Chat scene={scene} />
      </div>
    </div>
  );
}
