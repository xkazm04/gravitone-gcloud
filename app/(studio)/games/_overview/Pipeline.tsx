// DIRECTION B - PIPELINE: every game as a row along the road from concepts to playable. A cleared stage holds what it
// made; the stage a game is at holds what waits there and on whom - the owner's acts in amber, the agent's work in
// violet - and the stages ahead are hatched. The game whose acts wait on the owner most comes first.
import type { CSSProperties } from "react";
import Link from "next/link";

import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import { GAME_STAGES } from "@gt/domain/game";

import { playHref, workHref, type OverviewGame, type Wait } from "./facts.ts";
import { EndingKinds, LookFace, Pic, StageChip } from "./Marks.tsx";
import o from "./overview.module.css";

function WaitRow({ w }: { readonly w: Wait }) {
  return (
    <li className={o.wait} data-who={w.who}>
      <span className={o.waitWho}>{w.who}</span>
      <span className={o.waitWords}>{w.words}</span>
    </li>
  );
}

export function Pipeline({ games }: { readonly games: readonly OverviewGame[] }) {
  return (
    <div className={o.pipe} role="table" aria-label="Games by stage">
      <div className={o.pipeHead} role="row">
        <span role="columnheader" className={o.pipeLeadHead}>
          game
        </span>
        {GAME_STAGES.map((s, k) => (
          <span key={s} role="columnheader" className={o.pipeStage}>
            <b>{k + 1}</b> {s}
          </span>
        ))}
      </div>
      {games.map((g, i) => (
        <div key={g.slug} role="row" className={o.pipeRow} data-stage={g.stage} style={{ "--i": i } as CSSProperties}>
          <div role="rowheader" className={o.pipeLead}>
            <Link className={o.pipeThumb} href={workHref(g)} prefetch={false} aria-label={g.title}>
              {g.cover !== undefined ? <Pic src={g.cover} alt="" width={320} className={o.posterImg} absent="" /> : <LookFace g={g} size="sm" />}
            </Link>
            <div className={o.pipeName}>
              <Link className={o.pipeTitle} href={workHref(g)} prefetch={false}>
                {g.title}
              </Link>
              <span className={o.chips}>
                <StageChip g={g} />
              </span>
              <span className={o.pipeFigures}>
                <Tally value={g.yours.length} label="yours" />
                <Tally value={g.screens} label="screens" />
                {g.screens > 0 && (
                  <Link className={o.pipePlay} href={playHref(g.slug)} prefetch={false}>
                    play
                  </Link>
                )}
              </span>
              <EndingKinds endings={g.endings} />
            </div>
          </div>
          {g.cells.map((c) => (
            <div key={c.stage} role="cell" className={o.cell} data-at={c.at}>
              {c.made !== undefined && <span className={o.made}>{c.made}</span>}
              {c.waits.length > 0 && (
                <ul className={o.waits}>
                  {c.waits.map((w) => (
                    <WaitRow key={w.words} w={w} />
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
