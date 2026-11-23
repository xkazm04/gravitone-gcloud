"use client";

// THE ART STYLES AS INPUT SOURCES (spark games S3, the console direction): each style a source on the desk's input bay
// - its sample screen when one is drawn (only the game's own look has one), the hatched ground named "not drawn" when
// none is, its name, its look in words - and a press patches it: patching a source is the owner's pick of the art
// style, pressed again it is unpatched. The patched source's jack is lit. On a read-only game the patch is off
// (aria-disabled, so the source stays in the tab order with its name). A stand-in is tagged `fixture`.
//
// A source with no sample, or only a DRY stand-in, takes "draw sample" beneath it (./Draw.tsx, S3 WP-L3): the
// receipt, then the job, then the sample in its place. A stand-in sample is marked `dry`; a sample of a game with no
// screen yet was drawn from its concept (WP-L4).
//
// WHAT IS DRAWN IN WHICH LOOK (WP-L4, ./drawn.ts): each source counts the screens drawn in it, and the patched one -
// the look new draws are made in - names every other look screens are still drawn in, since a pick redraws nothing.
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { SourceTag } from "@gt/ui/components/source/SourceTag.tsx";

import { pictureUrl, type RoomArt } from "../../_port/types.ts";
import { DrawSample } from "./Draw.tsx";
import type { DrawnLook } from "./drawn.ts";
import s from "./inputs.module.css";

export type InputBayProps = {
  readonly art: readonly RoomArt[];
  readonly picked: string | null;
  /** The stand-ins' ids: each tagged `fixture`. */
  readonly standIn: readonly string[];
  readonly elsewhere: string;
  readonly disabled?: boolean;
  /** The drawn screens by the look they were drawn in. */
  readonly drawn?: readonly DrawnLook[];
  readonly onPatch: (id: string) => void;
};

function Counts({ id, on, drawn }: { readonly id: string; readonly on: boolean; readonly drawn: readonly DrawnLook[] }) {
  const mine = drawn.find((d) => d.id === id);
  const others = on ? drawn.filter((d) => d.id !== id) : [];
  if (mine === undefined && others.length === 0) return null;
  return (
    <span className={s.counts}>
      {mine !== undefined && <Chip label={`${mine.n} drawn`} casing="lower" name={`${mine.n} ${mine.n === 1 ? "screen" : "screens"} drawn in ${mine.name}`} />}
      {others.map((d) => (
        <Chip key={d.id} label={`${d.n} drawn in ${d.name}`} tone="amber" casing="lower" />
      ))}
    </span>
  );
}

export function InputBay({ art, picked, standIn, elsewhere, disabled = false, drawn = [], onPatch }: InputBayProps) {
  return (
    <ol className={s.bay} aria-label="Art styles">
      {art.map((a, i) => {
        const on = picked === a.id;
        const src = a.sample?.url === undefined ? undefined : pictureUrl(a.sample);
        const dry = a.sampleDry === true;
        const fact = src !== undefined ? `sample · ${a.sampleScreenId ?? "concept"}${dry ? " · dry" : ""}` : a.sampleSha === undefined ? "not drawn" : elsewhere;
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
            <Counts id={a.id} on={on} drawn={drawn} />
            {(a.sampleSha === undefined || dry) && <DrawSample artId={a.id} />}
          </li>
        );
      })}
    </ol>
  );
}
