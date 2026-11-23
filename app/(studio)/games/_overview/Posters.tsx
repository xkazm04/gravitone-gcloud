// DIRECTION A - POSTERS: each game as a poster. The start screen's picture large (its concept's look in words while
// nothing is drawn here), the title over it, the stage on its corner; under it the road of stages as pips, the four
// departments' counts, and the endings as pictures, each edged in its kind's colour. The newest game leads, wide.
import type { CSSProperties } from "react";
import Link from "next/link";

import { Button } from "@gt/ui/components/button/Button.tsx";

import { gameHref, playHref, workHref, type OverviewGame } from "./facts.ts";
import { Departments, EndingKinds, LookFace, Pic, StageChip, StagePips } from "./Marks.tsx";
import o from "./overview.module.css";

const ENDS_SHOWN = 8;

export function Posters({ games }: { readonly games: readonly OverviewGame[] }) {
  return (
    <ul className={o.grid}>
      {games.map((g, i) => (
        <li key={g.slug} className={o.cardItem} style={{ "--i": i } as CSSProperties} data-lead={i === 0 ? "" : undefined}>
          <article className={o.card} data-stage={g.stage}>
            <Link className={o.poster} href={workHref(g)} prefetch={false} aria-label={`${g.title}, ${g.stage}`}>
              {g.cover !== undefined ? <Pic src={g.cover} alt="" width={i === 0 ? 1280 : 640} className={o.posterImg} absent="" /> : <LookFace g={g} />}
              <span className={o.corner}>
                <StageChip g={g} />
              </span>
              <span className={o.posterFoot}>
                <span className={o.posterTitle}>{g.title}</span>
                {g.concept !== undefined && g.cover !== undefined && <span className={o.posterLook}>{g.concept.look}</span>}
              </span>
            </Link>
            <div className={o.cardBody}>
              <div className={o.cardRow}>
                <StagePips g={g} />
                <Departments g={g} />
              </div>
              <div className={o.cardRow}>
                <EndingKinds endings={g.endings} />
                <span className={o.cardActs}>{g.screens > 0 && <Button label="play" size="sm" glyphAfter="chevR" href={playHref(g.slug)} />}</span>
              </div>
              {g.endingFaces.length > 0 && (
                <ol className={o.ends} aria-label="Endings">
                  {g.endingFaces.slice(0, ENDS_SHOWN).map((e) => (
                    <li key={e.id} className={o.end} data-kind={e.kind}>
                      <Link href={`${gameHref(g.slug)}#${e.id}`} prefetch={false} className={o.endLink} aria-label={`${e.kind} ending: ${e.name}`}>
                        <Pic src={e.src} alt={e.name} width={160} className={o.endPic} absent={g.coverAbsent ?? "not drawn"} />
                        <span className={o.endName}>{e.name}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
