"use client";

// THE ART STYLES AS INPUT SOURCES (spark games S3, the console direction): each style a source on the desk's input bay
// - its sample screen when one is drawn (only the game's own look has one), the hatched ground named "not drawn" when
// none is, its name, its look in words - and a press patches it: patching a source is the owner's pick of the art
// style, pressed again it is unpatched. The patched source's jack is lit. On a read-only game the patch is off
// (aria-disabled, so the source stays in the tab order with its name). A stand-in is tagged `fixture`.
//
// A source with no sample, or only a DRY stand-in, takes "draw sample" beneath it (./Draw.tsx, S3 WP-L3): the
// receipt, then the job, then the sample in its place. A stand-in sample is marked `dry`.
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";

import { pictureUrl, type RoomArt } from "../../_port/types.ts";
import { DrawSample } from "./Draw.tsx";
import s from "./inputs.module.css";

export type InputBayProps = {
  readonly art: readonly RoomArt[];
  readonly picked: string | null;
  /** The stand-ins' ids: each tagged `fixture`. */
  readonly standIn: readonly string[];
  readonly elsewhere: string;
  readonly disabled?: boolean;
  readonly onPatch: (id: string) => void;
};

export function InputBay({ art, picked, standIn, elsewhere, disabled = false, onPatch }: InputBayProps) {
  return (
    <ol className={s.bay} aria-label="Art styles">
      {art.map((a, i) => {
        const on = picked === a.id;
        const src = a.sample?.url === undefined ? undefined : pictureUrl(a.sample);
        const dry = a.sampleDry === true;
        const fact = src !== undefined && a.sampleScreenId !== undefined ? `sample · ${a.sampleScreenId}${dry ? " · dry" : ""}` : a.sampleSha === undefined ? "not drawn" : elsewhere;
        return (
          <li key={a.id} className={s.item}>
            <button type="button" className={s.source} aria-pressed={on} aria-disabled={disabled || undefined} onClick={() => (disabled ? undefined : onPatch(a.id))} aria-label={`${on ? "Patched" : "Patch"} ${a.name}${a.round === undefined ? "" : `, round ${a.round}`}, ${fact}`}>
              <span className={s.jack} aria-hidden="true">
                IN {i + 1}
              </span>
              {src !== undefined ? <Plate src={src} alt="" width={320} className={s.sample} /> : <PlateMissing label={a.sampleSha === undefined ? "not drawn" : elsewhere} className={s.sample} />}
              <span className={s.words}>
                <b className={s.name}>
                  <span className={s.nameText}>{a.name}</span>
                  {standIn.includes(a.id) && <SourceTag kind="fixture" />}
                  {dry && <Chip label="dry" casing="lower" />}
                  {a.round !== undefined && <i className={s.round}>round {a.round}</i>}
                </b>
                <span className={s.look}>{a.look}</span>
                <span className={s.fact}>{fact}</span>
              </span>
            </button>
            {(a.sampleSha === undefined || dry) && <DrawSample artId={a.id} />}
          </li>
        );
      })}
    </ol>
  );
}
