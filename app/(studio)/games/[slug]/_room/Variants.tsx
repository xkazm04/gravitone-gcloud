"use client";

// A SCREEN'S PICTURE VARIANTS (spark games S2 WP6a; the winner's `.pg-variants`, room.css 371-376): three slots - the
// drawn ones, the shown one ringed, each other one a press that makes it the shown picture (pickVariant) - and the ask
// for the slots not drawn yet, receipt first (./Ask.tsx), with the job drawing them while it runs. The Codex seat bills
// nothing per draw; the receipt still says what it will draw.
import { useState } from "react";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { GameAskButton } from "./Ask.tsx";
import { artJobOf } from "./jobs.ts";
import { JobMark } from "./JobMark.tsx";
import { Picture } from "./Parts.tsx";
import { useLive, useRoom } from "./RoomContext.tsx";
import p from "./parts.module.css";

export const VARIANT_SLOTS = 3;

export function VariantSlots({ id }: { readonly id: string }) {
  const { m, acts, refresh, locked } = useRoom();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const rs = m.room.get(id);
  const drawn = rs?.variants ?? [];
  const shown = rs?.picture?.variantId;
  const pick = async (variantId: string): Promise<void> => {
    if (busy !== null) return;
    setBusy(variantId);
    setError(undefined);
    const r = await acts.pickVariant({ slug: m.view.game.slug, screenId: id, variantId });
    setBusy(null);
    if (r.ok) refresh();
    else setError(r.error.error);
  };
  return (
    <>
      <div className={p.slots}>
        {Array.from({ length: VARIANT_SLOTS }, (_, i) => {
          const v = drawn[i];
          if (v === undefined) {
            return (
              <div key={i} className={p.slot} data-empty="">
                <span className={p.slotEmpty}>variant {i + 1}</span>
              </div>
            );
          }
          if (v.id === shown) {
            return (
              <div key={v.id} className={p.slot} data-picked="">
                <Picture pic={v.picture} width={320} alt={`variant ${i + 1}`} />
                <span className={p.pickedMark}>picked</span>
              </div>
            );
          }
          return (
            <button key={v.id} type="button" className={p.slot} data-role="variant-pick" disabled={locked !== undefined || busy !== null} aria-busy={busy === v.id} aria-label={`show variant ${i + 1} of ${id}`} onClick={() => void pick(v.id)}>
              <Picture pic={v.picture} width={320} alt="" />
              <span className={p.pickMark}>pick</span>
            </button>
          );
        })}
      </div>
      {error !== undefined && <ErrorLine message={error} live />}
    </>
  );
}

/** The ask for the variants a screen does not hold yet; absent when all three are drawn. */
export function MoreVariants({ id }: { readonly id: string }) {
  const { m, acts } = useRoom();
  const live = useLive();
  const held = m.room.get(id)?.variants.length ?? 0;
  const job = artJobOf(live.jobs, id);
  const room = VARIANT_SLOTS - held;
  return (
    <>
      {room > 0 && (job === undefined || job.state === "failed") && <GameAskButton label={held === 0 ? "draw the picture" : `${room} more ${room === 1 ? "variant" : "variants"}`} ask={() => acts.askArt({ slug: m.view.game.slug, screenId: id })} />}
      <JobMark job={job} />
    </>
  );
}
