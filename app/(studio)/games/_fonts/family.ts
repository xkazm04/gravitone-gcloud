// A HUD FACE BY ID, as a CSS font-family value: the variable ./hudFonts.ts declares on the games routes, then a
// generic of the face's kind, so a frame drawn before the file arrives (display: swap) or outside /games still reads.
// Pure and client-safe - it names the variables and never imports next/font. The value goes on a game frame's inline
// style, never into a module stylesheet: a HUD face is per-game content, like a picture's src, not a design token.
import { HUD_FONT_FACTS, type HudFontId, type HudFontKind } from "@gt/domain/gameLook";

const GENERIC: Readonly<Record<HudFontKind, string>> = { serif: "serif", slab: "serif", sans: "sans-serif", condensed: "sans-serif", hand: "cursive", display: "serif" };

export const hudFontVar = (id: HudFontId): string => `--gt-hud-${id}`;

export function hudFamily(id: HudFontId): string {
  return `var(${hudFontVar(id)}), ${GENERIC[HUD_FONT_FACTS[id].kind]}`;
}
