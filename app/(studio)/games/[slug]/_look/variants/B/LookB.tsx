"use client";

// LOOK VARIANT B - SPECIMEN (spark games S3, /prototype). The Look department as a typographer's specimen and proof
// sheet. TYPE: each proposed HUD set as a specimen slip in the game's own words (the overview, a narrow column), and
// the slip in hand pulled as a proof over six real screens with crop marks and a printer's slug of its faces, sizes
// and colours (the detail, the most room); compare sets the three over the screen in hand side by side; a frame
// pressed opens one proof large (the third level). PLATES: the art styles as numbered plates with captions; only a
// drawn sample is a picture. The pick is an "approved" stamp. Whose the proposals are is stated once, as a fact:
// `fixture` is the fixture universe's stand-ins, never the agent's answer. No ornament slot is drawn: none is drawn.
import { useMemo, useState } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import type { LookProps } from "../../types.ts";
import { Compare } from "./Compare.tsx";
import { Approve, Ask } from "./LookParts.tsx";
import { Plates } from "./Plates.tsx";
import { ProofModal } from "./ProofModal.tsx";
import { ProofSheet, showsChoices } from "./ProofSheet.tsx";
import { Specimen } from "./Specimen.tsx";
import { Stamp } from "./Stamp.tsx";
import { proofScreens, specimenWords } from "./words.ts";
import l from "./lookB.module.css";
import p from "./proof.module.css";

type Room = "type" | "plates";
type Face = "line" | "choices";

export function LookB(props: LookProps) {
  const { game, screens, roles, fonts, sel, look, acts } = props;
  const [room, setRoom] = useState<Room>("type");
  const [inProof, setInProof] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [face, setFace] = useState<Face>("line");
  const [compareFace, setCompareFace] = useState<Face>("line");
  const words = useMemo(() => specimenWords(game.title, screens, sel, roles), [game.title, screens, sel, roles]);
  const proof = useMemo(() => proofScreens(screens, sel), [screens, sel]);

  const shown = look.hud.find((h) => h.id === inProof) ?? look.hud.find((h) => h.id === look.pickedHud) ?? look.hud[0];
  const no = shown === undefined ? 0 : look.hud.indexOf(shown) + 1;
  const toggleHud = (id: string): void => acts.pickHud(look.pickedHud === id ? null : id);
  const pv = look.preview;
  const pvHud = pv === null ? undefined : look.hud.find((h) => h.id === pv.hudId);
  const pvScreen = pv === null ? undefined : screens.get(pv.screenId);

  return (
    <div className={l.look}>
      <header className={l.head}>
        <Seg<Room>
          label="Look"
          options={[
            { value: "type", label: "type", count: look.hud.length },
            { value: "plates", label: "plates", count: look.art.length },
          ]}
          value={room}
          onChange={setRoom}
        />
        {look.source === "fixture" && <Chip label="fixture" tone="violet" casing="lower" />}
        {game.locked !== undefined && <Chip label={`on ${game.locked}`} tone="violet" casing="lower" />}
        <span className={l.sel}>
          <b>{sel}</b> {screens.get(sel)?.title}
        </span>
        <span className={l.end}>
          {room === "type" ? (
            <Ask what="hud" label="three HUD styles" look={look} game={game} onAsk={acts.ask} />
          ) : (
            <Ask what="art" label="three art styles" look={look} game={game} onAsk={acts.ask} />
          )}
        </span>
      </header>
      {look.error !== null && <ErrorLine message={look.error} live />}

      {room === "plates" ? (
        <Plates game={game} look={look} acts={acts} />
      ) : look.hud.length === 0 || shown === undefined ? (
        <span className={l.none}>no HUD styles proposed</span>
      ) : (
        <div className={l.type}>
          <ol className={l.slips} aria-label="HUD styles">
            {look.hud.map((h, i) => (
              <Specimen
                key={h.id}
                hud={h}
                no={i + 1}
                words={words}
                fonts={fonts}
                picked={look.pickedHud === h.id}
                inProof={!compare && h.id === shown.id}
                onProof={() => {
                  setCompare(false);
                  setInProof(h.id);
                }}
              />
            ))}
          </ol>
          <div className={l.detail}>
            <div className={p.rail}>
              {!compare && (
                <>
                  <span className={p.railNo}>No. {no}</span>
                  <b className={p.railName}>{shown.name}</b>
                  {look.pickedHud === shown.id && <Stamp />}
                  <Approve on={look.pickedHud === shown.id} onPress={() => toggleHud(shown.id)} />
                </>
              )}
              <span className={p.railEnd}>
                {compare && (
                  <Seg<Face>
                    label="Compare face"
                    options={[
                      { value: "line", label: "line" },
                      { value: "choices", label: "choices" },
                    ]}
                    value={compareFace}
                    onChange={setCompareFace}
                  />
                )}
                <Toggle label="compare" on={compare} onToggle={setCompare} count={look.hud.length} />
              </span>
            </div>
            {compare ? (
              <Compare
                game={game}
                screens={screens}
                roles={roles}
                fonts={fonts}
                sel={sel}
                huds={look.hud}
                picked={look.pickedHud}
                source={look.source}
                face={compareFace}
                onPick={acts.pickHud}
                onOpen={(id) => {
                  setFace(compareFace);
                  acts.preview(id, sel);
                }}
              />
            ) : (
              <ProofSheet
                game={game}
                roles={roles}
                fonts={fonts}
                hud={shown}
                no={no}
                of={look.hud.length}
                source={look.source}
                proof={proof}
                onOpen={(id) => {
                  const i = proof.findIndex((s) => s.id === id);
                  const s = proof[i];
                  setFace(s !== undefined && showsChoices(s, i) ? "choices" : "line");
                  acts.preview(shown.id, id);
                }}
              />
            )}
          </div>
        </div>
      )}

      {pv !== null && pvHud !== undefined && pvScreen !== undefined && (
        <ProofModal
          key={pvHud.id}
          game={game}
          roles={roles}
          fonts={fonts}
          hud={pvHud}
          screen={pvScreen}
          proof={proof.some((s) => s.id === pvScreen.id) ? proof : [pvScreen]}
          picked={look.pickedHud === pvHud.id}
          source={look.source}
          initial={face}
          onPick={() => toggleHud(pvHud.id)}
          onStep={(id) => acts.preview(pvHud.id, id)}
          onSelect={acts.select}
          onClose={acts.closePreview}
        />
      )}
    </div>
  );
}
