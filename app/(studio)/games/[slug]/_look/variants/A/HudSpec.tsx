"use client";

// A HUD'S GRADING SHEET (variant A, CINEMA): what the bench's HUD is made of - its two faces set in themselves, its
// six colours as chips of the colour, and its shapes and sizes as facts - beside the idea in its own words. The faces
// and colours are the game's content, so they arrive inline through ../../hud.ts like the frame's own.
import { Facts } from "@gt/ui/components/facts/Facts.tsx";

import type { HudColors, HudStyle } from "@gt/domain/gameLook";

import { hudVars } from "../../hud.ts";
import type { LookFont } from "../../types.ts";
import h from "./spec.module.css";

const SWATCHES: readonly (keyof HudColors)[] = ["subtitle", "speaker", "panel", "choice", "choiceText", "accent"];
const SWATCH_NAME: Readonly<Record<keyof HudColors, string>> = {
  subtitle: "subtitle",
  speaker: "speaker",
  panel: "panel",
  choice: "choice",
  choiceText: "choice text",
  accent: "accent",
};

export function HudSpec({ hud, fonts }: { readonly hud: HudStyle; readonly fonts: readonly LookFont[] }) {
  const face = (id: string): LookFont | undefined => fonts.find((f) => f.id === id);
  const display = face(hud.fonts.display);
  const text = face(hud.fonts.text);
  return (
    <div className={h.spec} style={hudVars(hud)}>
      <p className={h.idea}>{hud.idea}</p>
      <div className={h.faces}>
        <span className={h.face}>
          <span className={h.display}>{display?.name ?? hud.fonts.display}</span>
          <span className={h.kind}>display · {display?.kind ?? ""}</span>
        </span>
        <span className={h.face}>
          <span className={h.text}>{text?.name ?? hud.fonts.text}</span>
          <span className={h.kind}>text · {text?.kind ?? ""}</span>
        </span>
      </div>
      <ul className={h.swatches} aria-label="Colours">
        {SWATCHES.map((k) => (
          <li key={k} className={h.swatch} style={{ ["--sw" as string]: hud.colors[k] }}>
            <span className={h.chip} aria-hidden="true" />
            <span className={h.swName}>{SWATCH_NAME[k]}</span>
          </li>
        ))}
      </ul>
      <Facts
        facts={[
          {
            term: "panel",
            value: `${hud.panel.shape} · ${hud.panel.position} · ${Math.round(hud.panel.width * 100)}%`,
          },
          {
            term: "choices",
            value: `${hud.choices.shape} · ${hud.choices.layout}`,
          },
          {
            term: "sizes",
            value: `subtitle ${hud.scale.subtitle} · speaker ${hud.scale.speaker} · choice ${hud.scale.choice}`,
          },
        ]}
      />
    </div>
  );
}
