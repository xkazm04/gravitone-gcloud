"use client";

// THE PROJECTION (variant A, CINEMA): one HUD over one frame of the reel, near the size it will be played at - the
// third level, over the bay. Each line of the screen in turn, then its title card or its end card; the other HUDs and
// the other frames of the reel one press away, so a HUD is compared at size; and the print. A dialog on the layer
// stack: Escape closes it, and focus goes back to the frame it was projected from. Its state is the Look's preview.
import { useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { useLayer } from "@gt/ui/layers/useLayer";

import type { HudStyle } from "@gt/domain/gameLook";

import { EndCard } from "../../../_player/variants/A/EndCard.tsx";
import { Letterbox } from "../../../_player/variants/A/Letterbox.tsx";
import type { PlayScreen } from "../../../_player/playView.ts";
import type { PlayerRole } from "../../../_player/types.ts";
import { choicesAsMet, type ReelFrame } from "./reel.ts";
import p from "./projection.module.css";

export type ProjectionProps = {
  readonly huds: readonly HudStyle[];
  readonly reel: readonly ReelFrame[];
  readonly hud: HudStyle;
  readonly screen: PlayScreen;
  readonly roles: ReadonlyMap<string, PlayerRole>;
  readonly printed: boolean;
  readonly onPrint: () => void;
  readonly onShow: (hudId: string, screenId: string) => void;
  readonly onClose: () => void;
  readonly elsewhere: string;
  readonly sel: string;
  readonly start?: string | undefined;
};

/** The screen's lines one at a time, then what follows the last. Re-mounted per screen, so it starts at line one. */
function Reel({ hud, screen, roles, elsewhere, sel, start }: Pick<ProjectionProps, "hud" | "screen" | "roles" | "elsewhere" | "sel" | "start">) {
  const [at, setAt] = useState(0);
  const n = screen.lines.length;
  const line = screen.lines[at];
  const speaker = line === undefined || line.narrator ? undefined : (roles.get(line.roleId)?.name ?? line.speaker);
  const done = at >= n;
  return (
    <>
      <div className={p.house}>
        <Letterbox
          hud={hud}
          picture={screen.picture}
          alt={screen.title}
          absent={screen.drawn ? elsewhere : "not drawn"}
          cut={screen.id}
          place={screen.place}
          speaker={speaker}
          text={line?.text}
          lineKey={line?.id}
          choices={done && screen.ending === undefined ? choicesAsMet(screen) : undefined}
          over={done && screen.ending !== undefined ? <EndCard ending={screen.ending} from={sel} start={start} /> : undefined}
          inert
          className={p.frame}
        />
      </div>
      <span className={p.lines}>
        <Button label="previous line" size="sm" disabled={at === 0} onPress={() => setAt((i) => Math.max(0, i - 1))} />
        <span className={p.count}>{done ? (screen.ending !== undefined ? "end card" : "title card") : `line ${at + 1} of ${n}`}</span>
        <Button label="next line" size="sm" disabled={done} onPress={() => setAt((i) => Math.min(n, i + 1))} />
      </span>
    </>
  );
}

export function Projection(props: ProjectionProps) {
  const { huds, reel, hud, screen, printed, onPrint, onShow, onClose } = props;
  const panel = useRef<HTMLElement | null>(null);
  useLayer(true, { kind: "dialog", panelRef: panel, onClose });
  const slate = reel.find((f) => f.screen.id === screen.id)?.slate;
  return (
    <div className={p.scrim}>
      <section ref={panel} className={p.panel} role="dialog" aria-modal="true" aria-label={`${hud.name} over ${screen.id}`} tabIndex={-1}>
        <header className={p.head}>
          <span className={p.slate}>
            {slate !== undefined && <b>{slate}</b>} {screen.id} · {screen.title}
          </span>
          {printed && <Chip label="print" tone="emerald" dot />}
          <Button label={printed ? "printed" : "print"} size="sm" tone={printed ? "emerald" : "neutral"} onPress={onPrint} />
          <button type="button" className={p.close} onClick={onClose} aria-label="Close the projection">
            Esc
          </button>
        </header>
        <Reel key={screen.id} {...props} />
        <footer className={p.foot}>
          <Seg label="HUD" options={huds.map((h) => ({ value: h.id, label: h.name }))} value={hud.id} onChange={(id) => onShow(id, screen.id)} />
          <Seg label="Reel" options={reel.map((f) => ({ value: f.screen.id, label: f.slate }))} value={screen.id} onChange={(id) => onShow(hud.id, id)} />
        </footer>
      </section>
    </div>
  );
}
