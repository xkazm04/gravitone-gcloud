"use client";

// THE ART STYLES AS GRADED REFERENCE STILLS (variant A, CINEMA): the proposals side by side at one size, each a
// scope-cropped still over its grade in words, so they compare as looks rather than as cards. Only a style with a
// sample drawn shows a picture, named by the screen it was drawn of; the rest show the black and say "not drawn".
// The game's own look is marked as such. The print mark is the pick.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";

import { pictureUrl, type RoomArt } from "../../../../_port/types.ts";
import st from "./stills.module.css";

const OWN = "art-own";

function Still({ art, printed, onPrint, elsewhere, n }: { readonly art: RoomArt; readonly printed: boolean; readonly onPrint: () => void; readonly elsewhere: string; readonly n: number }) {
  const src = pictureUrl(art.sample, 1280);
  const absent = art.sampleSha === undefined ? "not drawn" : elsewhere;
  return (
    <li className={st.still} data-printed={printed ? "" : undefined} style={{ ["--i" as string]: n }}>
      <div className={st.gate}>
        {src !== undefined ? <Plate src={src} alt={`${art.name}, sample`} className={st.pic} /> : <PlateMissing label={absent} className={st.pic} />}
        {src === undefined && <span className={st.absent}>{absent}</span>}
      </div>
      <span className={st.meta}>
        <b className={st.name}>{art.name}</b>
        {art.id === OWN && <Chip label="the game's look" tone="cyan" casing="lower" />}
        {printed && <Chip label="print" tone="emerald" dot />}
        {art.sampleScreenId !== undefined && <span className={st.sample}>sample · {art.sampleScreenId}</span>}
      </span>
      <p className={st.grade}>{art.look}</p>
      <span className={st.acts}>
        <Button label={printed ? "printed" : "print"} size="sm" tone={printed ? "emerald" : "neutral"} onPress={onPrint} />
      </span>
    </li>
  );
}

export function Stills({
  art,
  picked,
  onPick,
  elsewhere,
}: {
  readonly art: readonly RoomArt[];
  readonly picked: string | null;
  readonly onPick: (id: string | null) => void;
  readonly elsewhere: string;
}) {
  return (
    <ol className={st.stills} aria-label="Art styles">
      {art.map((a, i) => (
        <Still key={a.id} art={a} n={i} printed={picked === a.id} onPrint={() => onPick(picked === a.id ? null : a.id)} elsewhere={elsewhere} />
      ))}
    </ol>
  );
}
