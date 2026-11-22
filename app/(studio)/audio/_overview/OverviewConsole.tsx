// LOOK A - CONSOLE. The baseline's glass tiles at twice the size: the room's mark and word lead, the line of what
// comes out of it reads in body text, and what is in the room now sits in a foot under a hairline, like a channel
// strip's readout. Closest to the shipped desk; the bet is that the facts, not a new metaphor, were missing.
import Link from "next/link";

import { RoomGlyph } from "@gt/ui/components/glyph/RoomGlyph.tsx";

import type { RoomGroupData } from "./card.ts";
import s from "./console.module.css";
import f from "./overview.module.css";
import { StateLine } from "./StateLine.tsx";

export function OverviewConsole({ groups }: { readonly groups: readonly RoomGroupData[] }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.id} className={s.group} aria-label={g.label}>
          <h2 className={f.head}>{g.label}</h2>
          <ul className={s.cards}>
            {g.items.map((r) => (
              <li key={r.id}>
                <Link className={s.card} href={r.href} prefetch={false} data-room={r.id}>
                  <span className={s.top}>
                    {r.glyph !== undefined && <RoomGlyph name={r.glyph} className={s.mark} />}
                    <span className={s.name}>{r.label}</span>
                  </span>
                  {r.outcome !== null && <span className={s.outcome}>{r.outcome}</span>}
                  <span className={s.foot}>
                    <StateLine state={r.state} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
