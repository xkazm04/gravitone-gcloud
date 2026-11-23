"use client";

// ONE PAGE OF THE BOOK (player B): the running head, the plate with its marginal caption, the lines typeset, the
// options in the margin, the folio. Every face, colour and shape is the HUD's (../../../_look/hud.ts on the leaf's
// inline style and data attributes); the page is keyed by the step so a choice turns it.
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import { hudData, hudVars } from "../../../_look/hud.ts";
import type { PlayerProps } from "../../types.ts";
import { Margin } from "./Margin.tsx";
import { Typeset } from "./Typeset.tsx";
import b from "./leaf.module.css";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

export function Leaf({ game, roles, hud, player, acts }: PlayerProps) {
  const s = player.screen;
  const page = player.walk.length;
  return (
    <div className={b.trim}>
      <article className={b.leaf} style={hudVars(hud)} {...hudData(hud)} aria-label={`${s.id} ${s.title}`}>
        <div key={`${page}:${s.id}`} className={b.spread}>
          <header className={b.head}>
            <span className={b.running}>{game.title}</span>
            <span className={b.act}>Act {ROMAN[s.act - 1] ?? s.act}</span>
          </header>
          <figure className={b.plate}>
            {s.picture !== undefined ? <Plate src={s.picture} alt={s.title} width={1600} className={b.pic} /> : <PlateMissing label={s.drawn ? game.elsewhere : "not drawn"} className={b.pic} />}
          </figure>
          <figcaption className={b.caption}>
            <span className={b.capNo}>{s.id}</span>
            <span className={b.capTitle}>{s.title}</span>
            <span className={b.capPlace}>{s.place}</span>
          </figcaption>
          <Typeset screen={s} roles={roles} line={player.line} done={player.linesDone} voice={player.voice} onNext={acts.next} onPlay={acts.playLine} />
          <Margin screen={s} offered={player.offered} done={player.linesDone} onChoose={acts.choose} onRestart={acts.restart} />
          <footer className={b.folio} aria-label={`page ${page}`}>
            <span className={b.folioNo}>{page}</span>
          </footer>
        </div>
      </article>
    </div>
  );
}
