// A HUD'S PRINTER'S SLUG (look B): what a proof was set in, the way a printer marks it at the foot of the sheet - the
// two faces with their sizes (hundredths of the frame's height), the panel and the buttons, every colour as a swatch
// with its value, and whose proposal it is. Mono, on the proof's paper; the swatches read the HUD's own custom
// properties from the sheet's inline style (../../hud.ts).
import type { HudStyle } from "@gt/domain/gameLook";

import type { LookFont } from "../../types.ts";
import { faceName } from "./Specimen.tsx";
import p from "./proof.module.css";

const SWATCHES: readonly (readonly [string, keyof HudStyle["colors"]])[] = [
  ["subtitle", "subtitle"],
  ["speaker", "speaker"],
  ["panel", "panel"],
  ["choice", "choice"],
  ["choice text", "choiceText"],
  ["accent", "accent"],
];

export function HudSlug({ hud, fonts, source }: { readonly hud: HudStyle; readonly fonts: readonly LookFont[]; readonly source: "game" | "fixture" }) {
  return (
    <div className={p.slug}>
      <dl className={p.slugRow} aria-label={`${hud.name} set in`}>
        <dt>display</dt>
        <dd>
          {faceName(fonts, hud.fonts.display)} <b>{hud.scale.speaker}</b>
        </dd>
        <dt>text</dt>
        <dd>
          {faceName(fonts, hud.fonts.text)} <b>{hud.scale.subtitle}</b> · choice <b>{hud.scale.choice}</b>
        </dd>
        <dt>panel</dt>
        <dd>
          {hud.panel.shape} {hud.panel.position} <b>{Math.round(hud.panel.width * 100)}%</b>
        </dd>
        <dt>choices</dt>
        <dd>
          {hud.choices.shape} {hud.choices.layout}
        </dd>
        <dt>source</dt>
        <dd data-source={source}>{source}</dd>
      </dl>
      <ul className={p.slugRow} aria-label={`${hud.name} colours`}>
        {SWATCHES.map(([label, key]) => (
          <li key={key} className={p.swatch}>
            <i className={p.chip} data-c={key} aria-hidden="true" />
            {label} <b>{hud.colors[key]}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
