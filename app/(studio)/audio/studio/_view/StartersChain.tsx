"use client";
// LOOK B - SIGNAL CHAIN. The four starts are inputs on the left; the chain every one of them feeds is drawn across
// the top - start -> Make -> Master -> Package -> Release - with the chosen input lit at its head, and the chosen
// start's own door under the chain. The bet: the person sees that every way in ends on the same release.
import Link from "next/link";
import { useState } from "react";

import { Glyph } from "@gt/ui/components/glyph/Glyph.tsx";

import type { VariantProps } from "../_host/types.ts";
import s from "./starters.module.css";
import { BringTake, Example } from "./startParts.tsx";
import { DESCRIBE_EXAMPLES, STARTS, TAIL, type StartId } from "./starters.ts";

export function StartersChain({ start }: { readonly start: VariantProps["start"] }) {
  const [pick, setPick] = useState<StartId>("describe");
  const st = STARTS.find((x) => x.id === pick) ?? STARTS[0];
  if (st === undefined) return null;
  return (
    <div className={s.chainWrap}>
      <ul className={s.inputs} role="tablist" aria-label="ways in">
        {STARTS.map((x) => (
          <li key={x.id}>
            <button type="button" role="tab" aria-selected={x.id === pick} className={s.input} onClick={() => setPick(x.id)}>
              <span className={s.name}>{x.name}</span>
              <span className={s.from}>{x.from}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className={s.chainMain}>
        <ol className={s.tail} aria-label="the path a track walks">
          <li className={s.node} data-lit="">
            {st.name}
          </li>
          {TAIL.map((t) => (
            <li key={t} className={s.node}>
              <Glyph name="chevR" className={s.chev} />
              {t}
            </li>
          ))}
        </ol>
        <section className={s.detail} role="tabpanel" aria-label={st.name}>
          <span className={s.to}>→ {st.out}</span>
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
        </section>
      </div>
    </div>
  );
}
