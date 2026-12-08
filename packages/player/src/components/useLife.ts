"use client";

import { useEffect } from "react";

import { browserContext } from "../audio/context.ts";
import { followVisibility, Mixer } from "../audio/mixer.ts";
import type { MediaResolver } from "../media.ts";
import type { Player } from "../player.ts";

/** The player's life in a page: its sound, the tab it stands in, and what the device asks of motion. A browser with no sound
 *  to give says why, and the story is read; a sound that is simply not here is read in silence. */
export function useLife(player: Player, media: MediaResolver): void {
  useEffect(() => {
    let mixer: Mixer | undefined;
    const undo: (() => void)[] = [];
    try {
      const m = new Mixer({ context: browserContext(), media, prefs: player.snapshot().prefs, onProblem: (p) => (p.stage === "absent" ? undefined : player.fail(p.message)) });
      mixer = m;
      undo.push(followVisibility(m, document), () => void m.close());
    } catch (e) {
      player.fail(e instanceof Error ? e.message : String(e));
    }
    const seen = (): void => player.show(!document.hidden);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const follow = (): void => player.systemStill(still.matches);
    seen();
    follow();
    document.addEventListener("visibilitychange", seen);
    still.addEventListener("change", follow);
    void player.start(mixer);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      still.removeEventListener("change", follow);
      player.stop();
      for (const fn of undo) fn();
    };
  }, [player, media]);
}
