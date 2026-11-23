"use client";

// THE ART STYLES AS INPUT SOURCES (spark games S3, the console direction): each style a source on the desk's input bay
// - its sample screen when one is drawn (only the game's own look has one), the hatched ground named "not drawn" when
// none is, its name, its look in words - and a press patches it: patching a source is the owner's pick of the art
// style, pressed again it is unpatched. The patched source's jack is lit.
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import { pictureUrl, type RoomArt } from "../../_port/types.ts";
import s from "./inputs.module.css";

export function InputBay({ art, picked, elsewhere, onPatch }: { readonly art: readonly RoomArt[]; readonly picked: string | null; readonly elsewhere: string; readonly onPatch: (id: string) => void }) {
  return (
    <ol className={s.bay} aria-label="Art styles">
      {art.map((a, i) => {
        const on = picked === a.id;
        const src = a.sample?.url === undefined ? undefined : pictureUrl(a.sample);
        const fact = src !== undefined && a.sampleScreenId !== undefined ? `sample · ${a.sampleScreenId}` : a.sampleSha === undefined ? "not drawn" : elsewhere;
        return (
          <li key={a.id}>
            <button type="button" className={s.source} aria-pressed={on} onClick={() => onPatch(a.id)} aria-label={`${on ? "Patched" : "Patch"} ${a.name}, ${fact}`}>
              <span className={s.jack} aria-hidden="true">
                IN {i + 1}
              </span>
              {src !== undefined ? <Plate src={src} alt="" width={320} className={s.sample} /> : <PlateMissing label={a.sampleSha === undefined ? "not drawn" : elsewhere} className={s.sample} />}
              <span className={s.words}>
                <b className={s.name}>{a.name}</b>
                <span className={s.look}>{a.look}</span>
                <span className={s.fact}>{fact}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
