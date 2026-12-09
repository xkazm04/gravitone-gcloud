"use client";

// THE LINES MOST PLAYS HEAR (tiger S3), in the lines department: per listening stop, the screens and characters that make it,
// and its uncovered lines as one receipt. The stop resolves to screen ids on the server before the ask
// (../_actions/reach.ts), so the receipt drawn is an ordinary uncovered receipt and the confirm the room's own. Each ending's
// share of random plays sits under them. A share of random plays orders spending; nothing here refuses one.
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import { GameAskButton } from "./Ask.tsx";
import { pct, reachActs, useReach } from "./reachHeld.ts";
import { useRoom } from "./RoomContext.tsx";
import { fmt } from "./words.ts";
import r from "./reach.module.css";

export function ReachLines() {
  const { m } = useRoom();
  const g = m.view.game;
  const held = useReach(g.slug, g.updatedAt);
  const x = held.reach;
  const endName = (id: string): string => m.screen.get(id)?.ending?.name ?? id;
  return (
    <div className={r.reach} data-role="reach-lines">
      <div className={r.row}>
        <Chip label="random plays" value={x === undefined ? "…" : fmt(x.runs)} ghost casing="lower" />
        {x !== undefined && <Tally value={x.heard} label="chars a play" />}
        {held.running && x !== undefined && <Chip label="replaying" tone="amber" ghost casing="lower" />}
      </div>
      {x?.stops.map((s) => (
        <div key={s.of} className={r.row} data-role="reach-stop">
          <Tally value={pct(s.of)} label="of listening" />
          <span className={r.unknown}>
            {fmt(s.screens)} screens · {fmt(s.chars)} chars
          </span>
          <GameAskButton label={`record ${pct(s.of)}`} ask={() => reachActs().then((a) => a.askReachLinesAction({ slug: g.slug, of: s.of }))} />
        </div>
      ))}
      {x !== undefined && x.endings.length > 0 && (
        <div className={r.ends} data-role="reach-endings" role="group" aria-label="each ending's share of random plays">
          {x.endings.map((e) => (
            <Chip key={e.screenId} label={endName(e.screenId)} value={pct(e.share)} casing="lower" />
          ))}
        </div>
      )}
      {held.error !== undefined && <ErrorLine message={held.error} />}
    </div>
  );
}
