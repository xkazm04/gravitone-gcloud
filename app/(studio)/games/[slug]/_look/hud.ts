// A HUD STYLE AS A FRAME'S STYLE (spark games S3 P0), pure: the HudStyle's faces, colours, sizes and panel width as the
// custom properties ./hud.module.css reads, and its shapes, placement and form as data attributes. The values go on
// the frame's inline style because they are the game's content, chosen per game - a module stylesheet holds only the
// studio's tokens (npm run tokens:check), and declares a token default for every face and colour, so a frame with no
// HUD proposed still draws in the studio's own type. The sizes are numbers, not tokens: they are set here on every
// frame, from the HUD or from the defaults below, so they are spelled once.
//
// FORM. A landscape frame (a TV, a desktop window, a thumbnail) reads its sizes in hundredths of its height. A
// portrait frame (a phone) re-flows the HUD under the picture and reads its type off the screen's WIDTH instead:
// HUD_PORTRAIT_K hundredths of the width per scale unit (3.4 -> ~16 pt on a 390 pt phone, the size a phone body face
// sits at). The unit rides on `--hud-unit`, so one set of size rules draws both forms.
//
// ORNAMENTS (S3 WP-L3). A HUD's drawn parts, when their bytes are here (RoomHud.ornamentUrls), ride as `url()` custom
// properties beside the colours - game content, so inline, never in the module - and each present slot sets a data
// attribute the module draws it under. A slot that is absent leaves the parametric HUD as it is.
import type { CSSProperties } from "react";

import type { HudScale, HudStyle } from "@gt/domain/gameLook";

import type { RoomHud } from "../../_port/types.ts";

import { hudFamily } from "../../_fonts/family.ts";

export type HudForm = "landscape" | "portrait";

/** The studio's own type sizes, for a frame with no HUD proposed. */
export const HUD_DEFAULT_SCALE: HudScale = { subtitle: 3.2, speaker: 2.2, choice: 2.8 };
const DEFAULT_PANEL_WIDTH = 0.7;
/** Hundredths of a portrait screen's width per scale unit. */
export const HUD_PORTRAIT_K = 1.2;

/** The HUD in force: the picked one, else the first proposed; undefined when none is proposed. */
export function hudInForce(hud: readonly HudStyle[], picked: string | null | undefined): HudStyle | undefined {
  return hud.find((h) => h.id === picked) ?? hud[0];
}

const cssUrl = (u: string): string => `url("${u.replace(/["\\\s]/g, "")}")`;

/** The HUD as the door holds it: a kept tweak never sends the room's resolved ornament addresses. */
export function bareHud(h: RoomHud): HudStyle {
  const { ornamentUrls: _u, ...bare } = h;
  return bare;
}

export function hudVars(h: RoomHud | undefined, form: HudForm = "landscape"): CSSProperties {
  const s = h?.scale ?? HUD_DEFAULT_SCALE;
  const vars: Record<string, string> = {
    "--hud-unit": form === "portrait" ? `${HUD_PORTRAIT_K}cqw` : "1cqh",
    "--hud-subtitle-size": String(s.subtitle),
    "--hud-speaker-size": String(s.speaker),
    "--hud-choice-size": String(s.choice),
    "--hud-panel-width": String(h?.panel.width ?? DEFAULT_PANEL_WIDTH),
  };
  if (h !== undefined)
    Object.assign(vars, {
      "--hud-display": hudFamily(h.fonts.display),
      "--hud-text": hudFamily(h.fonts.text),
      "--hud-subtitle": h.colors.subtitle,
      "--hud-speaker": h.colors.speaker,
      "--hud-panel": h.colors.panel,
      "--hud-choice": h.colors.choice,
      "--hud-choice-text": h.colors.choiceText,
      "--hud-accent": h.colors.accent,
    });
  const o = h?.ornamentUrls;
  if (o?.corner !== undefined) vars["--hud-orn-corner"] = cssUrl(o.corner);
  if (o?.frame !== undefined) vars["--hud-orn-frame"] = cssUrl(o.frame);
  if (o?.buttonPlate !== undefined) vars["--hud-orn-plate"] = cssUrl(o.buttonPlate);
  return vars as CSSProperties;
}

export type HudData = {
  readonly "data-form": HudForm;
  readonly "data-panel": string;
  readonly "data-at": string;
  readonly "data-choices": string;
  readonly "data-layout": string;
  readonly "data-orn-corner"?: "";
  readonly "data-orn-frame"?: "";
  readonly "data-orn-plate"?: "";
};

export function hudData(h: RoomHud | undefined, form: HudForm = "landscape"): HudData {
  const o = h?.ornamentUrls;
  return {
    "data-form": form,
    "data-panel": h?.panel.shape ?? "box",
    "data-at": h?.panel.position ?? "bottom",
    "data-choices": h?.choices.shape ?? "plate",
    "data-layout": h?.choices.layout ?? "stack",
    ...(o?.corner === undefined ? {} : { "data-orn-corner": "" as const }),
    ...(o?.frame === undefined ? {} : { "data-orn-frame": "" as const }),
    ...(o?.buttonPlate === undefined ? {} : { "data-orn-plate": "" as const }),
  };
}
