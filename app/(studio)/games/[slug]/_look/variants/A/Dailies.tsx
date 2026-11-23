"use client";

// THE DAILIES (variant A, CINEMA): every HUD proposal hung as a strip of film down the grading reel, side by side - read
// across a row and one screen is graded three ways; read down a strip and one HUD runs the story. A strip's head
// carries the HUD's name in its own display face and the print mark when it is the pick; any frame puts that HUD and
// that screen on the bench.
import { Chip } from "@gt/ui/components/chip/Chip.tsx";

import type { HudStyle } from "@gt/domain/gameLook";

import { hudVars } from "../../hud.ts";
import type { ReelFrame } from "./reel.ts";
import { ReelShot } from "./ReelShot.tsx";
import d from "./dailies.module.css";

export type BenchAt = {
  readonly hudId: string;
  readonly slate: ReelFrame["slate"];
};

export type DailiesProps = {
  readonly huds: readonly HudStyle[];
  readonly reel: readonly ReelFrame[];
  readonly picked: string | null;
  readonly bench: BenchAt;
  readonly onBench: (at: BenchAt) => void;
  readonly elsewhere: string;
  readonly sel: string;
  readonly start?: string | undefined;
};

export function Dailies({ huds, reel, picked, bench, onBench, elsewhere, sel, start }: DailiesProps) {
  return (
    <div className={d.dailies} style={{ ["--strips" as string]: huds.length }} role="group" aria-label="Dailies">
      <span className={d.corner} aria-hidden="true" />
      {huds.map((h) => (
        <button key={h.id} type="button" className={d.head} style={hudVars(h)} aria-pressed={bench.hudId === h.id} onClick={() => onBench({ hudId: h.id, slate: bench.slate })}>
          <span className={d.name}>{h.name}</span>
          {picked === h.id && <Chip label="print" tone="emerald" dot />}
        </button>
      ))}
      {reel.map((f) => (
        <div key={f.slate} className={d.row} data-on={bench.slate === f.slate ? "" : undefined}>
          <span className={d.slate}>
            <b>{f.slate}</b>
            <span>{f.screen.id}</span>
          </span>
          {huds.map((h) => {
            const on = bench.hudId === h.id && bench.slate === f.slate;
            return (
              <button
                key={h.id}
                type="button"
                className={d.cell}
                data-on={on ? "" : undefined}
                data-strip={bench.hudId === h.id ? "" : undefined}
                aria-pressed={on}
                aria-label={`${h.name} over ${f.slate}, ${f.screen.id} ${f.screen.title}`}
                onClick={() => onBench({ hudId: h.id, slate: f.slate })}
              >
                <ReelShot frame={f} hud={h} elsewhere={elsewhere} sel={sel} start={start} still width={320} className={d.shot} />
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
