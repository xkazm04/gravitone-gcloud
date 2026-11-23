// /games, the list (spark games S2 WP7): a game per row - its title, its stage on the road from concepts to playable,
// its screens and how many are pictured, and the owning device of a game imported read-only. The row is one link to
// the game's room. WP6 replaces this with the three overview directions behind `?view=`.
import type { CSSProperties } from "react";
import Link from "next/link";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { PipRow } from "@gt/ui/components/piprow/PipRow.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import { GAME_STAGES } from "@gt/domain/game";

import { gameHref, stageIndex, type GameFacts } from "./facts.ts";
import l from "./list.module.css";

export function GameList({ rows }: { readonly rows: readonly GameFacts[] }) {
  return (
    <ol className={l.rows}>
      {rows.map((g, i) => {
        const at = stageIndex(g.stage);
        return (
          <li key={g.slug} className={l.item} style={{ "--i": i } as CSSProperties}>
            <Link className={l.row} href={gameHref(g.slug)} prefetch={false} data-stage={g.stage}>
              <span className={l.head}>
                <span className={l.title}>{g.title}</span>
                <span className={l.chips}>
                  <Chip label={g.stage} tone={g.stage === "playable" ? "emerald" : "cyan"} casing="lower" dot />
                  {g.owner !== undefined && <Chip label="on" value={g.owner} tone="violet" casing="lower" name={`owned by ${g.owner}, read-only`} />}
                </span>
              </span>
              <PipRow looks={GAME_STAGES.map((_, k) => (k < at || g.stage === "playable" ? "done" : k === at ? "awaiting" : "idle"))} label={`stage ${g.stage}, ${at + 1} of ${GAME_STAGES.length}`} />
              <span className={l.tallies}>
                <Tally value={g.screens} label="screens" />
                <Tally value={g.pictured} of={g.screens} label="pictured" />
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
