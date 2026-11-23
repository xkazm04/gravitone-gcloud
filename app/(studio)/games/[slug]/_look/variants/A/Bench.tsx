"use client";

// THE BENCH (variant A, CINEMA): one HUD over one frame of the reel at working size - where the owner grades - with
// the HUD's sheet beside it and the two acts: print it (the pick; pressed again, the print comes off) and project it
// (the frame near full size, ./Projection.tsx). Changing frame is a cut, the same as in the player.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";

import type { HudStyle } from "@gt/domain/gameLook";

import { hudVars } from "../../hud.ts";
import type { LookFont } from "../../types.ts";
import { HudSpec } from "./HudSpec.tsx";
import type { ReelFrame } from "./reel.ts";
import { ReelShot } from "./ReelShot.tsx";
import b from "./bench.module.css";

export type BenchProps = {
  readonly hud: HudStyle;
  readonly frame: ReelFrame;
  readonly printed: boolean;
  readonly onPrint: () => void;
  readonly onProject: () => void;
  readonly fonts: readonly LookFont[];
  readonly elsewhere: string;
  readonly sel: string;
  readonly start?: string | undefined;
};

export function Bench({ hud, frame, printed, onPrint, onProject, fonts, elsewhere, sel, start }: BenchProps) {
  return (
    <section className={b.bench} aria-label={`Bench: ${hud.name} over ${frame.screen.id}`}>
      <header className={b.head}>
        <span className={b.name} style={hudVars(hud)}>
          {hud.name}
        </span>
        {printed && <Chip label="print" tone="emerald" dot />}
        <span className={b.slate}>
          <b>{frame.slate}</b> {frame.screen.id} · {frame.screen.title}
        </span>
      </header>
      <div className={b.body}>
        <div className={b.house}>
          <button type="button" className={b.frameBtn} onClick={onProject} aria-label={`Project ${hud.name} over ${frame.screen.id}`}>
            <ReelShot frame={frame} hud={hud} elsewhere={elsewhere} sel={sel} start={start} width={1280} className={b.frame} />
          </button>
        </div>
        <aside className={b.side}>
          <HudSpec hud={hud} fonts={fonts} />
          <span className={b.acts}>
            <Button label={printed ? "printed" : "print"} tone={printed ? "emerald" : "neutral"} solid={!printed} onPress={onPrint} />
            <Button label="project" onPress={onProject} />
          </span>
        </aside>
      </div>
    </section>
  );
}
