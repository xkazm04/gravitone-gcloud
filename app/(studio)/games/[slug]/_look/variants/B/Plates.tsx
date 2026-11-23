"use client";

// THE ART STYLES AS PLATES (look B): each proposal a numbered plate on paper with its caption - its name and its look in
// the agent's words, verbatim - and the screen its sample is of. Only a style with a drawn sample shows a picture; the
// others stand as the hatched ground, named "not drawn", because nothing is drawn unasked.
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import { pictureUrl, type RoomArt } from "../../../../_port/types.ts";
import type { LookProps } from "../../types.ts";
import { Approve } from "./LookParts.tsx";
import { Stamp } from "./Stamp.tsx";
import p from "./plates.module.css";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

function Picture({ art, elsewhere }: { readonly art: RoomArt; readonly elsewhere: string }) {
  const src = pictureUrl(art.sample);
  if (src !== undefined) return <Plate src={src} alt={art.name} width={960} className={p.pic} />;
  const why = art.sampleSha === undefined ? "not drawn" : elsewhere;
  return (
    <>
      <PlateMissing label={why} className={p.pic} />
      <span className={p.absent} aria-hidden="true">
        {why}
      </span>
    </>
  );
}

export function Plates({ game, look, acts }: Pick<LookProps, "game" | "look" | "acts">) {
  return (
    <ol className={p.plates} aria-label="Art styles">
      {look.art.map((a, i) => {
        const on = look.pickedArt === a.id;
        const drawn = pictureUrl(a.sample) !== undefined;
        return (
          <li key={a.id} className={p.plate} style={{ ["--n" as string]: i }}>
            <div className={p.rail}>
              <span className={p.no}>Plate {ROMAN[i] ?? i + 1}</span>
              <span className={p.end}>
                {on && <Stamp />}
                <Approve on={on} onPress={() => acts.pickArt(on ? null : a.id)} />
              </span>
            </div>
            <figure className={p.page}>
              <div className={p.frame} data-drawn={drawn ? "" : undefined}>
                <Picture art={a} elsewhere={game.elsewhere} />
              </div>
              <figcaption className={p.caption}>
                <b className={p.name}>{a.name}</b>
                <span className={p.look}>{a.look}</span>
                {a.sampleScreenId !== undefined && <span className={p.from}>sample · {a.sampleScreenId}</span>}
              </figcaption>
            </figure>
          </li>
        );
      })}
    </ol>
  );
}
