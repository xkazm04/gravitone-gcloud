"use client";

// ONE HUD SET AS A TYPE SPECIMEN (look B): the pairing shown in the game's own words - the title in the display face, a
// line with its speaker in the text face, a choice in the HUD's button shape - on the HUD's own panel colour, so the
// specimen proofs the colours with the faces. Its number, name and faces sit above it on the studio's ground.
// Pressing it puts it on the proof sheet.
import type { HudStyle } from "@gt/domain/gameLook";

import { hudData, hudVars } from "../../hud.ts";
import type { LookFont } from "../../types.ts";
import { Stamp } from "./Stamp.tsx";
import type { SpecimenWords } from "./words.ts";
import s from "./specimen.module.css";

export const faceName = (fonts: readonly LookFont[], id: string): string => fonts.find((f) => f.id === id)?.name ?? id;

type Props = {
  readonly hud: HudStyle;
  readonly no: number;
  readonly words: SpecimenWords;
  readonly fonts: readonly LookFont[];
  readonly picked: boolean;
  readonly inProof: boolean;
  readonly onProof: () => void;
};

export function Specimen({ hud, no, words, fonts, picked, inProof, onProof }: Props) {
  const display = fonts.find((f) => f.id === hud.fonts.display);
  const text = fonts.find((f) => f.id === hud.fonts.text);
  return (
    <li className={s.slip} data-proof={inProof ? "" : undefined} style={{ ["--n" as string]: no }}>
      <button type="button" className={s.btn} aria-pressed={inProof} onClick={onProof} aria-label={`${hud.name}: ${display?.name ?? hud.fonts.display} and ${text?.name ?? hud.fonts.text}`}>
        <span className={s.head}>
          <span className={s.no}>No. {no}</span>
          <b className={s.name}>{hud.name}</b>
          {picked && <Stamp />}
          <span className={s.faces}>
            {display?.name ?? hud.fonts.display} / {text?.name ?? hud.fonts.text}
          </span>
        </span>
        <span className={s.specimen} style={hudVars(hud)} {...hudData(hud)}>
          <span className={s.display}>{words.display}</span>
          {words.said.text !== undefined && (
            <span className={s.said}>
              {words.said.speaker !== undefined && <span className={s.speaker}>{words.said.speaker}</span>}
              <span className={s.text}>{words.said.text}</span>
            </span>
          )}
          {words.choice !== undefined && (
            <span className={s.choice}>
              <span className={s.key}>1</span>
              {words.choice}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
