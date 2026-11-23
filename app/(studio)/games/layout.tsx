// /games/* - the games routes' one addition to the shell: the curated HUD faces as CSS variables (./_fonts/hudFonts.ts),
// declared here and nowhere else, so only a games page carries them. The box draws nothing (display: contents).
import type { ReactNode } from "react";

import { HUD_FONT_CLASS } from "./_fonts/hudFonts.ts";
import f from "./_fonts/fonts.module.css";

export default function GamesLayout({ children }: { readonly children: ReactNode }) {
  return <div className={`${f.fonts} ${HUD_FONT_CLASS}`}>{children}</div>;
}
