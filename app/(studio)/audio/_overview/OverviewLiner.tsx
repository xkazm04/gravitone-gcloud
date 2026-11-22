// LOOK C - LINER NOTES. Each room a record sleeve: a square art zone washed in its group's hue with the room's mark
// drawn large, then the name and the line of what comes out, set like a sleeve's back. The state is a stamp in the
// art's corner. The rooms are few, fixed and curated, so they earn art (owner's card-art rule, 2026-08-30).
import Link from "next/link";

import { RoomGlyph } from "@gt/ui/components/glyph/RoomGlyph.tsx";

import type { RoomGroupData } from "./card.ts";
import s from "./liner.module.css";
import f from "./overview.module.css";
import { StateLine } from "./StateLine.tsx";

export function OverviewLiner({ groups }: { readonly groups: readonly RoomGroupData[] }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.id} className={s.group} aria-label={g.label} data-group={g.id}>
          <h2 className={f.head}>{g.label}</h2>
          <ul className={s.sleeves}>
            {g.items.map((r) => (
              <li key={r.id}>
                <Link className={s.sleeve} href={r.href} prefetch={false} data-room={r.id}>
                  <span className={s.art}>
                    {r.glyph !== undefined && <RoomGlyph name={r.glyph} className={s.mark} />}
                    <span className={s.stamp}>
                      <StateLine state={r.state} />
                    </span>
                  </span>
                  <span className={s.back}>
                    <span className={s.name}>{r.label}</span>
                    {r.outcome !== null && <span className={s.outcome}>{r.outcome}</span>}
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
