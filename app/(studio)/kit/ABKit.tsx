"use client";

// THE A/B SPECIMENS (spark audio-compose-unify S2): the master stage's strip and switch, drawn from a stub handle so
// the kit plays no audio. A cyan before, an emerald after, the kept chip, and the after side still rendering.
import { ABStrip } from "@gt/ui/components/ab/ABStrip.tsx";
import { ABSwitch } from "@gt/ui/components/ab/ABSwitch.tsx";
import type { AB } from "@gt/ui/components/ab/useAB.ts";

import { Spec } from "./Spec.tsx";
import k from "./kit.module.css";

const PEAKS_A = Array.from({ length: 320 }, (_, i) => 0.35 + 0.25 * Math.abs(Math.sin(i / 7)));
const PEAKS_B = PEAKS_A.map((p) => Math.min(1, p * 1.5));

const ab = (side: "before" | "after", paired: boolean): AB => ({
  side,
  choose: () => undefined,
  playing: false,
  loading: false,
  toggle: () => undefined,
  seek: () => undefined,
  clock: 71,
  duration: 297,
  failed: null,
  peaks: (s) => (s === "before" ? PEAKS_A : paired ? PEAKS_B : null),
  paired,
});

export function ABSpecimen() {
  return (
    <Spec names={["ABStrip", "ABSwitch"]} source="ab/ABStrip.tsx · ab/ABSwitch.tsx · keys A B Space" wide>
      <div className={k.col}>
        <ABStrip ab={ab("after", true)} name="Glass Harbour" />
        <ABSwitch ab={ab("after", true)} before={{ word: "Before", facts: "−16.8 LUFS · −1.9 dBTP" }} after={{ word: "After", facts: "−14.1 LUFS · −1.0 dBTP" }} kept="after" />
        <ABSwitch ab={ab("before", false)} before={{ word: "Before", facts: "−16.8 LUFS · −1.9 dBTP" }} after={{ word: "After", facts: "rendering" }} />
      </div>
    </Spec>
  );
}
