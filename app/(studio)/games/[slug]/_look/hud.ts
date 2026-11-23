// A HUD STYLE AS A FRAME'S STYLE (spark games S3 P0), pure: the HudStyle's faces, colours, sizes and panel width as the
// custom properties ./hud.module.css reads, and its shapes and placement as data attributes. The values go on the
// frame's inline style because they are the game's content, chosen per game - a module stylesheet holds only the
// studio's tokens (npm run tokens:check), and declares a token default for every one of these, so a frame with no
// HUD proposed still draws in the studio's own type.
import type { CSSProperties } from "react";

import type { HudStyle } from "@gt/domain/gameLook";

import { hudFamily } from "../../_fonts/family.ts";

/** The HUD in force: the picked one, else the first proposed; undefined when none is proposed. */
export function hudInForce(hud: readonly HudStyle[], picked: string | null | undefined): HudStyle | undefined {
  return hud.find((h) => h.id === picked) ?? hud[0];
}

export function hudVars(h: HudStyle | undefined): CSSProperties {
  if (h === undefined) return {};
  const vars: Record<string, string> = {
    "--hud-display": hudFamily(h.fonts.display),
    "--hud-text": hudFamily(h.fonts.text),
    "--hud-subtitle": h.colors.subtitle,
    "--hud-speaker": h.colors.speaker,
    "--hud-panel": h.colors.panel,
    "--hud-choice": h.colors.choice,
    "--hud-choice-text": h.colors.choiceText,
    "--hud-accent": h.colors.accent,
    "--hud-subtitle-size": String(h.scale.subtitle),
    "--hud-speaker-size": String(h.scale.speaker),
    "--hud-choice-size": String(h.scale.choice),
    "--hud-panel-width": String(h.panel.width),
  };
  return vars as CSSProperties;
}

export type HudData = { readonly "data-panel": string; readonly "data-at": string; readonly "data-choices": string; readonly "data-layout": string };

export function hudData(h: HudStyle | undefined): HudData {
  return { "data-panel": h?.panel.shape ?? "box", "data-at": h?.panel.position ?? "bottom", "data-choices": h?.choices.shape ?? "plate", "data-layout": h?.choices.layout ?? "stack" };
}
