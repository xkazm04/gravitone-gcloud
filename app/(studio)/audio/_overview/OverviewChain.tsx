// LOOK B - SIGNAL CHAIN. The rooms drawn as the path a track walks: four numbered columns, Make -> Refine -> Learn
// -> Ship, joined by a chevron, each room a compact block in its column. The outcome line is the room's link in the
// chain; the state sits on the block's right edge. The bet: a person reads the desk as ONE flow (the spark's
// shared tail), not as ten equal doors.
import Link from "next/link";

import { Glyph } from "@gt/ui/components/glyph/Glyph.tsx";
import { RoomGlyph } from "@gt/ui/components/glyph/RoomGlyph.tsx";

import type { RoomGroupData } from "./card.ts";
import s from "./chain.module.css";
import f from "./overview.module.css";
import { StateLine } from "./StateLine.tsx";

export function OverviewChain({ groups }: { readonly groups: readonly RoomGroupData[] }) {
  return (
    <ol className={s.chain} aria-label="rooms in order">
      {groups.map((g, i) => (
        <li key={g.id} className={s.step}>
          <h2 className={s.stepHead}>
            <span className={s.num}>{String(i + 1).padStart(2, "0")}</span>
            <span className={f.head}>{g.label}</span>
            {i < groups.length - 1 && <Glyph name="chevR" className={s.arrow} />}
          </h2>
          <ul className={s.blocks}>
            {g.items.map((r) => (
              <li key={r.id}>
                <Link className={s.block} href={r.href} prefetch={false} data-room={r.id}>
                  <span className={s.row}>
                    {r.glyph !== undefined && <RoomGlyph name={r.glyph} className={s.mark} />}
                    <span className={s.name}>{r.label}</span>
                    <span className={s.state}>
                      <StateLine state={r.state} />
                    </span>
                  </span>
                  {r.outcome !== null && <span className={s.outcome}>{r.outcome}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
