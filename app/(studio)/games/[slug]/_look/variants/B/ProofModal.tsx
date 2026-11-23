"use client";

// ONE PROOF PULLED LARGE (look B, the department's third level): a HUD over one screen at the size it plays, inside its
// crop marks on paper, its slug beneath; the line or the choices, the screens of the proof to step through, the
// approval, and the screen taken in hand in the room. A dialog on the layer stack: Esc closes it.
import { useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { useLayer } from "@gt/ui/layers/useLayer";

import type { HudStyle } from "@gt/domain/gameLook";

import { HudFrame } from "../../HudFrame.tsx";
import { hudVars } from "../../hud.ts";
import type { LookProps } from "../../types.ts";
import type { PlayScreen } from "../../../_player/playView.ts";
import { HudSlug } from "./HudSlug.tsx";
import { Approve } from "./LookParts.tsx";
import { Crop } from "./ProofSheet.tsx";
import { Stamp } from "./Stamp.tsx";
import { choicesOn, saidOn } from "./words.ts";
import m from "./modal.module.css";
import p from "./proof.module.css";

type Face = "line" | "choices";

type Props = Pick<LookProps, "game" | "roles" | "fonts"> & {
  readonly hud: HudStyle;
  readonly screen: PlayScreen;
  readonly proof: readonly PlayScreen[];
  readonly picked: boolean;
  readonly source: "game" | "fixture";
  readonly initial: Face;
  readonly onPick: () => void;
  readonly onStep: (screenId: string) => void;
  readonly onSelect: (screenId: string) => void;
  readonly onClose: () => void;
};

export function ProofModal({ game, roles, fonts, hud, screen, proof, picked, source, initial, onPick, onStep, onSelect, onClose }: Props) {
  const panel = useRef<HTMLElement | null>(null);
  const [face, setFace] = useState<Face>(initial);
  useLayer(true, { kind: "dialog", panelRef: panel, onClose });
  const at = proof.findIndex((s) => s.id === screen.id);
  const step = (d: number): void => {
    const next = proof[(at + d + proof.length) % proof.length];
    if (next !== undefined) onStep(next.id);
  };
  const said = saidOn(screen, roles);
  const choices = choicesOn(screen);
  const showChoices = face === "choices" && choices.length > 0;
  return (
    <div className={m.scrim}>
      <section ref={panel} className={m.modal} role="dialog" aria-modal="true" aria-label={`${hud.name} over ${screen.id}`} tabIndex={-1}>
        <header className={m.head}>
          <span className={m.where}>
            <b>{screen.id}</b> {screen.title}
          </span>
          <b className={m.name}>{hud.name}</b>
          {picked && <Stamp />}
          <span className={m.end}>
            <Seg<Face>
              label="Proof face"
              options={[
                { value: "line", label: "line" },
                { value: "choices", label: "choices", count: choices.length },
              ]}
              value={showChoices ? "choices" : "line"}
              onChange={setFace}
            />
            {proof.length > 1 && at >= 0 && (
              <>
                <Button label="previous" size="sm" onPress={() => step(-1)} />
                <Button label="next" size="sm" onPress={() => step(1)} />
              </>
            )}
            <Approve on={picked} onPress={onPick} />
            <Button label="take in hand" size="sm" onPress={() => onSelect(screen.id)} />
            <Button label="close" size="sm" onPress={onClose} />
          </span>
        </header>
        <div className={`${p.sheet} ${m.sheet}`} style={hudVars(hud)}>
          <Crop className={m.crop}>
            <HudFrame
              hud={hud}
              picture={screen.picture}
              alt={screen.title}
              absent={screen.drawn ? game.elsewhere : "not drawn"}
              width={1280}
              {...(showChoices ? { choices } : { speaker: said.speaker, text: said.text })}
            />
          </Crop>
          <HudSlug hud={hud} fonts={fonts} source={source} />
        </div>
      </section>
    </div>
  );
}
