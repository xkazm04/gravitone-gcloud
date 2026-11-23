"use client";

// CONTINUE IN COMPOSE (spark audio-compose-unify S2): the cover's picked winner, or its filed remix, filed as a take
// (once: a second press answers the same take) and carried into a new Compose conversation, whose first turn names it
// (../../studio/url.ts continueHref; the arrival is ../../studio/_host/RemakeSeed.tsx).
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { continueHref } from "../../studio/url.ts";
import type { CoverActs } from "../contract.ts";
import { failWords } from "./useAfterPick.ts";
import s from "./cover.module.css";

export function ContinuePart({ id, which, acts }: { readonly id: string; readonly which: "winner" | "remix"; readonly acts: CoverActs }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = (): void => {
    if (busy) return;
    setBusy(true);
    setError(null);
    acts.continueInCompose(id, which).then(
      (r) => {
        if (r.ok) router.push(continueHref(r.value.takeId, "cover"));
        else {
          setError(r.error.error);
          setBusy(false);
        }
      },
      (e: unknown) => {
        setError(failWords(e));
        setBusy(false);
      },
    );
  };
  return (
    <div className={s.fields} data-continue={which}>
      <div className={s.row}>
        <Button label={busy ? "Filing the take" : "Continue in Compose"} tone="violet" size="sm" glyphAfter="chevR"pending={busy} disabled={busy} onPress={go} />
      </div>
      {error !== null && <ErrorLine message={error} live />}
    </div>
  );
}
