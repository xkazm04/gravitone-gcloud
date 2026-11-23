"use client";

// THE THREE PROOFS SIDE BY SIDE (look B): every proposed HUD over the same screen - the screen in hand - showing its
// line or its choices, each on its own sheet with its slug, and the approval over each.
import type { HudStyle } from "@gt/domain/gameLook";

import { HudFrame } from "../../HudFrame.tsx";
import { hudVars } from "../../hud.ts";
import type { LookProps } from "../../types.ts";
import { HudSlug } from "./HudSlug.tsx";
import { Approve } from "./LookParts.tsx";
import { Crop } from "./ProofSheet.tsx";
import { Stamp } from "./Stamp.tsx";
import { choicesOn, saidOn } from "./words.ts";
import p from "./proof.module.css";

type Props = Pick<LookProps, "game" | "screens" | "roles" | "fonts" | "sel"> & {
  readonly huds: readonly HudStyle[];
  readonly picked: string | null;
  readonly source: "game" | "fixture";
  readonly onPick: (id: string | null) => void;
  readonly face: "line" | "choices";
  readonly onOpen: (hudId: string) => void;
};

export function Compare({ game, screens, roles, fonts, sel, huds, picked, source, face, onPick, onOpen }: Props) {
  const s = screens.get(sel);
  const said = saidOn(s, roles);
  const choices = choicesOn(s);
  const showChoices = face === "choices" && choices.length > 0;
  const absent = s?.drawn === true ? game.elsewhere : "not drawn";
  return (
    <div className={p.compare}>
      {huds.map((h, i) => (
        <section key={h.id} className={p.column} aria-label={h.name}>
          <div className={p.rail}>
            <span className={p.railNo}>No. {i + 1}</span>
            <b className={p.railName}>{h.name}</b>
            <span className={p.railEnd}>
              {picked === h.id && <Stamp />}
              <Approve on={picked === h.id} onPress={() => onPick(picked === h.id ? null : h.id)} />
            </span>
          </div>
          <div className={p.sheet} style={hudVars(h)}>
            <Crop>
              <HudFrame hud={h} picture={s?.picture} alt="" absent={absent} width={960} {...(showChoices ? { choices } : { speaker: said.speaker, text: said.text })} />
              <button type="button" className={p.frameBtn} onClick={() => onOpen(h.id)} aria-label={`${h.name} over ${sel}, ${showChoices ? "choices" : "line"}`} />
            </Crop>
            <HudSlug hud={h} fonts={fonts} source={source} />
          </div>
        </section>
      ))}
    </div>
  );
}
