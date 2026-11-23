"use client";

// THE ART STYLES AS INPUT SOURCES (console direction): each style a source on the desk's input bay - its sample screen
// when one is drawn (only the game's own look has one), the hatched ground named "not drawn" when none is, its name,
// its look in words, and the patch: patching a source is the owner's pick of the art style.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import { pictureUrl, type RoomArt } from "../../../../_port/types.ts";
import s from "./inputs.module.css";

export function InputBay({ art, picked, elsewhere, onPatch }: { readonly art: readonly RoomArt[]; readonly picked: string | null; readonly elsewhere: string; readonly onPatch: (id: string) => void }) {
  return (
    <ol className={s.bay} aria-label="Art styles">
      {art.map((a, i) => {
        const on = picked === a.id;
        const src = a.sample?.url === undefined ? undefined : pictureUrl(a.sample);
        return (
          <li key={a.id} className={s.source} data-patched={on ? "" : undefined}>
            <span className={s.jack} aria-hidden="true">
              IN {i + 1}
            </span>
            {src !== undefined ? <Plate src={src} alt={a.name} width={320} className={s.sample} /> : <PlateMissing label={a.sampleSha === undefined ? "not drawn" : elsewhere} className={s.sample} />}
            <span className={s.words}>
              <b className={s.name}>{a.name}</b>
              <span className={s.look}>{a.look}</span>
              <span className={s.fact}>{src !== undefined && a.sampleScreenId !== undefined ? `sample · ${a.sampleScreenId}` : a.sampleSha === undefined ? "not drawn" : elsewhere}</span>
            </span>
            <span className={s.patch}>
              <Button label={on ? "patched" : "patch"} size="sm" tone="cyan" solid={on} onPress={() => onPatch(a.id)} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}
