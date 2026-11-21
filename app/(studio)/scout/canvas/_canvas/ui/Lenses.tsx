"use client";

// THE LENSES IN THE HEADER (spark canvas-agent; the winner's chrome.js Legend, moved). Each state is the lens that
// isolates it, with its count: pressing one lights it (and the agent's `lens` op lights the same chip, through
// st.setLens); `night` also frames the latest night. "kept most" follows the river kept most often, and `projected`
// opens the two illustrative assumptions the fans are drawn from.
//
// The legend's "dry bed" key is not carried over. It was a key, not a lens (no control), naming the dashed rose line
// of a dry stretch; the map names that river itself ("dry beds · horror, food", scene/build.ts), and the river's
// sheet says why it is dry, so the key added a third telling of a thing already labelled where it is drawn.

import { useSyncExternalStore } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import type { Tone as ChipTone } from "@gt/ui/components/chip/tone.ts";

import { flyBox, locate } from "../render/camera.ts";
import { lensOk } from "../render/prims.ts";
import { shortNight } from "../scene/geo.ts";
import type { CanvasStore } from "../store.ts";
import type { Lens } from "../tables.ts";
import { useCanvas } from "../useCanvas.ts";
import t from "./toolbar.module.css";

type LensKey = Exclude<Lens, null>;
type LensRow = readonly [LensKey, ChipTone, string];

/** The lenses in the legend's order; `night` names the latest night. */
export const lensRows = (latest: string): readonly LensRow[] => [
  ["waits", "amber", "waits on you"],
  ["kept", "emerald", "kept"],
  ["open", "amber", "undecided"],
  ["pending", "cyan", "rendering"],
  ["dead", "rose", "failed · rejected"],
  ["outline-kept", "violet", "outlined"],
  ["paused", "neutral", "paused"],
  ["night", "cyan", `night ${shortNight(latest)}`],
];

/** Light a lens (or put it out); `night` frames the latest night's lots. */
export function pickLens(st: CanvasStore, k: LensKey): void {
  const s = st.scene;
  st.setLens(k);
  if (st.ui.lens !== "night") return;
  const its = s.items.filter((it) => it.at === s.latest);
  if (its.length === 0) return;
  flyBox(st, Math.min(...its.map((i) => i.x)) - 80, Math.min(...its.map((i) => i.y)) - 80, Math.max(...its.map((i) => i.x)) + 120, Math.max(...its.map((i) => i.y)) + 80, 2.2);
}

/** Fly to the river kept most often and open its sheet. */
export function followTop(st: CanvasStore): void {
  const r = st.scene.rivers.find((x) => x.rank === 1);
  if (r === undefined) return;
  locate(st, { type: "river", ref: r });
  st.openSheet({ type: "river", ref: r });
}

/** Under this width an unlit lens draws its dot and count only; its word is its accessible name and its hover title. */
const COMPACT = "(max-width: 2200px)";
const subscribe = (cb: () => void): (() => void) => {
  const m = window.matchMedia(COMPACT);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

export function Lenses() {
  const st = useCanvas();
  // Words are dropped from the DOM, not drawn at 0px: the type floor reads every text node it can see.
  const compact = useSyncExternalStore(subscribe, () => window.matchMedia(COMPACT).matches, () => false);
  const s = st.scene;
  const count = (k: Lens): number => s.items.filter((it) => lensOk(k, s.latest, it)).length;
  return (
    <div className={t.lenses} role="group" aria-label="States" data-role="lenses">
      {lensRows(s.latest).map(([k, tone, word]) => (
        <span key={k} className={t.lens} title={compact && st.ui.lens !== k ? word : undefined}>
          <Chip label={compact && st.ui.lens !== k ? "" : word} name={`${word} ${count(k)}`} value={count(k)} tone={tone} dot casing="lower" pressed={st.ui.lens === k} onPress={() => pickLens(st, k)} />
        </span>
      ))}
      <Chip label="kept most" tone="emerald" casing="lower" onPress={() => followTop(st)} />
      <Chip label="projected" ghost casing="lower" pressed={st.ui.projOpen} onPress={() => st.set("projOpen", !st.ui.projOpen)} />
    </div>
  );
}
