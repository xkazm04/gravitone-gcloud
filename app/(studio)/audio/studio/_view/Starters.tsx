"use client";
// THE EMPTY MAKE (spark audio-compose-unify; prototype audio-entry, owner's pick 2026-11-22: Console). Drawn where
// "no answer yet" stood (./View.tsx): the four ways into a song as glass tiles in the overview's face. "Describe it"
// spans the row and holds four example asks that go to the studio agent as the person's words; the other three
// starts sit under it, each naming what goes in and what comes out, with its one act.
import Link from "next/link";

import { RoomGlyph, type RoomGlyphName } from "@gt/ui/components/glyph/RoomGlyph.tsx";

import type { VariantProps } from "../_host/types.ts";
import s from "./starters.module.css";
import { BringTake, Example } from "./startParts.tsx";
import { DESCRIBE_EXAMPLES, STARTS, type StartId } from "./starters.ts";

const MARK: Readonly<Record<StartId, RoomGlyphName>> = { describe: "compose", cover: "cover", hunt: "hunt", suno: "release" };

export function Starters({ start }: { readonly start: VariantProps["start"] }) {
  return (
    <ul className={s.consoleGrid}>
      {STARTS.map((st) => (
        <li key={st.id} className={s.tile} data-start={st.id}>
          <span className={s.tileTop}>
            <RoomGlyph name={MARK[st.id]} className={s.mark} />
            <span className={s.name}>{st.name}</span>
          </span>
          <span className={s.io}>
            <span className={s.from}>{st.from}</span> <span className={s.to}>→ {st.out}</span>
          </span>
          {st.id === "describe" && (
            <span className={s.examples}>
              {DESCRIBE_EXAMPLES.map((t) => (
                <Example key={t} text={t} say={start.say} />
              ))}
            </span>
          )}
          {st.href !== undefined && (
            <Link className={s.go} href={st.href} prefetch={false}>
              {st.act ?? st.name}
            </Link>
          )}
          {st.id === "suno" && <BringTake bring={start.bring} />}
        </li>
      ))}
    </ul>
  );
}
