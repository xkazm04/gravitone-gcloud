"use client";

// ONE HUD PROOFED OVER THE GAME (look B): a printer's proof on paper - the HUD set over six real screens of the game,
// each inside its crop marks, the screens alternating a line and the choices so both states are proofed, and the
// slug down the sheet's outer edge. A pressed frame opens it large. The sheet carries the HUD's custom properties so the slug's
// swatches are the HUD's own colours.
import type { ReactNode } from "react";

import type { HudStyle } from "@gt/domain/gameLook";

import { HudFrame } from "../../HudFrame.tsx";
import { hudVars } from "../../hud.ts";
import type { LookProps } from "../../types.ts";
import type { PlayScreen } from "../../../_player/playView.ts";
import { HudSlug } from "./HudSlug.tsx";
import { choicesOn, saidOn } from "./words.ts";
import p from "./proof.module.css";

/** A frame inside four pairs of crop marks. */
export function Crop({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <div className={`${p.crop}${className === undefined ? "" : ` ${className}`}`}>{children}</div>;
}

/** Whether proof cell `i` shows the screen's choices (odd cells that have any) or its line. */
export const showsChoices = (s: PlayScreen, i: number): boolean => i % 2 === 1 && s.choices.length > 0;

type Props = Pick<LookProps, "game" | "roles" | "fonts"> & {
  readonly hud: HudStyle;
  readonly no: number;
  readonly of: number;
  readonly source: "game" | "fixture";
  readonly proof: readonly PlayScreen[];
  readonly onOpen: (screenId: string) => void;
};

export function ProofSheet({ game, roles, fonts, hud, no, of, source, proof, onOpen }: Props) {
  return (
    <section key={hud.id} className={p.sheet} style={hudVars(hud)} aria-label={`Proof ${no} of ${of}: ${hud.name}`}>
      <header className={p.sheetHead}>
        <span className={p.proofNo}>
          proof {no}/{of}
        </span>
        <h3 className={p.sheetName}>{hud.name}</h3>
        <p className={p.idea}>{hud.idea}</p>
      </header>
      <div className={p.body}>
        <ol className={p.grid}>
          {proof.map((s, i) => {
            const choices = showsChoices(s, i);
            const said = saidOn(s, roles);
            return (
              <li key={s.id} className={p.cell} style={{ ["--n" as string]: i }}>
                <Crop>
                  <HudFrame
                    hud={hud}
                    picture={s.picture}
                    alt=""
                    absent={s.drawn ? game.elsewhere : "not drawn"}
                    width={640}
                    {...(choices ? { choices: choicesOn(s) } : { speaker: said.speaker, text: said.text })}
                  />
                  <button type="button" className={p.frameBtn} onClick={() => onOpen(s.id)} aria-label={`${hud.name} over ${s.id} ${s.title}, ${choices ? "choices" : "line"}`} />
                </Crop>
                <span className={p.cellSlug}>
                  <b>{s.id}</b> {choices ? `choices ${s.choices.length}` : said.speaker === undefined ? "narration" : said.speaker}
                </span>
              </li>
            );
          })}
        </ol>
        <HudSlug hud={hud} fonts={fonts} source={source} />
      </div>
    </section>
  );
}
