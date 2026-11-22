// A CROWNED MUSIC LEAF CONTINUES IN COMPOSE (spark audio-compose-unify S2): the crown kept the take (it is pending on
// the Arrange board); "Continue in Compose" opens a new conversation whose first turn names it (../studio/url.ts
// continueHref). Read off the stored hunt, not held from the press, so it survives a reload. An sfx hunt draws none:
// the studio makes no effects, and an sfx crown ends on the Arrange board as it did.
import type { HuntLeafView, HuntOpenView } from "@gt/ui/components/audio/hunt.ts";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";

import { continueHref } from "../studio/url.ts";
import s from "./hunt.module.css";

export type Crowned = { readonly leaf: HuntLeafView; readonly takeId: string };

/** Each crowned leaf with the take its crown kept: the newest kept take of the leaf, else its newest take. */
export function crownedTakes(hunt: Pick<HuntOpenView, "kind" | "nodes" | "takes">): readonly Crowned[] {
  if (hunt.kind !== "music") return [];
  const out: Crowned[] = [];
  for (const leaf of hunt.nodes) {
    if (!leaf.winner || leaf.takeIds.length === 0) continue;
    const kept = [...leaf.takeIds].reverse().find((id) => hunt.takes[id]?.verdict === "kept");
    const takeId = kept ?? leaf.takeIds[leaf.takeIds.length - 1];
    if (takeId !== undefined) out.push({ leaf, takeId });
  }
  return out;
}

export function ContinueCrowned({ hunt }: { readonly hunt: HuntOpenView }) {
  const crowned = crownedTakes(hunt);
  if (crowned.length === 0) return null;
  return (
    <section className={s.huntPart} aria-label="continue in compose">
      <CapsHeading text="crowned" tally={{ value: crowned.length }} level={3} />
      {crowned.map(({ leaf, takeId }) => (
        <div key={leaf.id} className={s.huntHead} role="group" aria-label={leaf.label}>
          <Chip label="crowned" value={leaf.label} tone="emerald" casing="lower" />
          <Button label="Continue in Compose" tone="violet" size="sm" glyphAfter="chevR" href={continueHref(takeId, "hunt")} />
        </div>
      ))}
    </section>
  );
}
