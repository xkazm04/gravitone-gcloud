"use client";
// LOOK C - LINER NOTES. Four sleeves in the overview's Liner face. "Describe it" is the A-side: its four example
// asks are a numbered track listing, each one a press that sends it. The other sleeves carry what goes in, what
// comes out, and their one door.
import Link from "next/link";

import { RoomGlyph, type RoomGlyphName } from "@gt/ui/components/glyph/RoomGlyph.tsx";

import type { VariantProps } from "../_host/types.ts";
import s from "./starters.module.css";
import { BringTake, Example } from "./startParts.tsx";
import { DESCRIBE_EXAMPLES, STARTS, type StartId } from "./starters.ts";

const MARK: Readonly<Record<StartId, RoomGlyphName>> = { describe: "compose", cover: "cover", hunt: "hunt", suno: "release" };

export function StartersLiner({ start }: { readonly start: VariantProps["start"] }) {
  return (
    <ul className={s.linerGrid}>
      {STARTS.map((st) => (
        <li key={st.id} className={s.sleeve} data-start={st.id}>
          <span className={s.art}>
            <RoomGlyph name={MARK[st.id]} className={s.bigMark} />
            <span className={s.side}>{st.id === "describe" ? "A" : "B"}</span>
          </span>
          <span className={s.back}>
            <span className={s.name}>{st.name}</span>
            <span className={s.io}>
              <span className={s.from}>{st.from}</span> <span className={s.to}>→ {st.out}</span>
            </span>
            {st.id === "describe" && (
              <ol className={s.listing}>
                {DESCRIBE_EXAMPLES.map((t, i) => (
                  <li key={t}>
                    <Example text={t} say={start.say} index={i} />
                  </li>
                ))}
              </ol>
            )}
            {st.href !== undefined && (
              <Link className={s.go} href={st.href} prefetch={false}>
                {st.act ?? st.name}
              </Link>
            )}
            {st.id === "suno" && <BringTake bring={start.bring} />}
          </span>
        </li>
      ))}
    </ul>
  );
}
