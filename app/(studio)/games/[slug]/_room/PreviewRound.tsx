"use client";

// A ROUND OF FIVE DESIGNED PREVIEWS, the casting before the slate (spark games S2 WP6a), drawn only where one is still
// open: its previews, each with its play mark, and the pick, taken after the preview was heard, whose create job writes
// the role's voice. A new round is a slate (./Casting.tsx).
import { useState } from "react";

import { EarButton } from "@gt/ui/components/audio/EarButton.tsx";
import { useEar } from "@gt/ui/components/audio/useEar.ts";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { RoomRound } from "../_live/types.ts";
import { JobMark } from "./JobMark.tsx";
import { useRoom } from "./RoomContext.tsx";
import k from "./ask.module.css";

/** Still to be decided: it did not fail, and no pick of it has become a voice. */
export const isOpenRound = (r: RoomRound | undefined): r is RoomRound => r !== undefined && r.state !== "failed" && r.state !== "cancelled" && r.pick?.state !== "done";

export function PreviewRound({ round, name }: { readonly round: RoomRound; readonly name: string }) {
  const { acts, refresh, locked } = useRoom();
  const ear = useEar();
  const [heard, setHeard] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const play = (id: string, href: string): void => {
    ear.toggle(href);
    setHeard((h) => (h[id] === undefined ? { ...h, [id]: new Date().toISOString() } : h));
  };
  const pick = async (candidateId: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const at = heard[candidateId];
    const r = await acts.pickVoice({ roundJobId: round.jobId, candidateId, mode: round.dry ? "dry" : "live", ...(at === undefined ? {} : { heardAt: at }) });
    setBusy(false);
    if (r.ok) refresh();
    else setError(r.error.error);
  };
  const picked = round.pick?.candidateId;
  return (
    <div className={k.cast} data-role="preview-round">
      <JobMark job={round} />
      {round.candidates.map((c) => {
        const href = c.url;
        const on = picked === c.id;
        return (
          <div key={c.id} className={k.cand} data-picked={on ? "" : undefined}>
            <EarButton state={ear.stateOf(href)} name={`${c.label} for ${name}`} onPress={() => play(c.id, href)} />
            <span className={k.grow}>{c.label}</span>
            {on ? (
              <Chip label="picked" tone="emerald" casing="lower" />
            ) : (
              <button type="button" className={k.small} disabled={locked !== undefined || busy || picked !== undefined || heard[c.id] === undefined} aria-label={`pick ${c.label} for ${name}`} onClick={() => void pick(c.id)}>
                pick
              </button>
            )}
          </div>
        );
      })}
      {round.pick !== undefined && <JobMark job={round.pick} />}
      {ear.failed !== null && <ErrorLine message={ear.failed} />}
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}
