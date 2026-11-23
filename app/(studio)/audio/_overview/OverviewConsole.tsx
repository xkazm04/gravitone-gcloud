"use client";
// The overview's cards (prototype audio-entry, owner's pick 2026-11-22: Console over Signal chain and Liner notes),
// each a @gt/ui RoomCard in the column's groups. A client island only for the route: a card's plain click is a
// client navigation (the next/link the kit does not import), a modified click the browser's own.
import { useRouter } from "next/navigation";

import { RoomCard } from "@gt/ui/components/room-card/RoomCard.tsx";

import type { RoomGroupData } from "./card.ts";
import s from "./console.module.css";
import f from "./overview.module.css";
import { StateLine } from "./StateLine.tsx";

export function OverviewConsole({ groups }: { readonly groups: readonly RoomGroupData[] }) {
  const router = useRouter();
  const open = (href: string) => router.push(href);
  return (
    <>
      {groups.map((g) => (
        <section key={g.id} className={s.group} aria-label={g.label}>
          <h2 className={f.head}>{g.label}</h2>
          <ul className={s.cards}>
            {g.items.map((r) => (
              <li key={r.id}>
                <RoomCard
                  href={r.href}
                  name={r.label}
                  outcome={r.outcome}
                  room={r.id}
                  onOpen={open}
                  {...(r.glyph !== undefined ? { glyph: r.glyph } : {})}
                  {...(r.state !== null ? { state: <StateLine state={r.state} /> } : {})}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
