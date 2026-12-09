"use client";

// WHAT THE SEARCH READ OF ONE CHOICE (tiger C3; @gt/domain/gameReadings): chips on a choice row - decides, echo (with the
// sibling it echoes), re-done - from the last search of the game as it is written now. A search of an earlier write says
// nothing here: a reading of another game is no reading of this one. One the owner settled as written is drawn ghosted.
// Loaded lazily by ./Parts.tsx, so the room's first load carries none of it.
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { readingKey } from "@gt/domain/gameReadings";

import { useRoom } from "./RoomContext.tsx";
import { useHeld } from "./searchHeld.ts";
import p from "./parts.module.css";

export function ChoiceWeights({ screenId, choiceId }: { readonly screenId: string; readonly choiceId: string }) {
  const { m } = useRoom();
  const g = m.view.game;
  const x = useHeld(g.slug).found;
  if (x === undefined || x.updatedAt !== g.updatedAt) return null;
  const r = x.readings;
  const decides = r.decides?.includes(`${screenId}/${choiceId}`) === true;
  const redone = r.redone.find((d) => d.screenId === screenId && d.choiceId === choiceId);
  const echoes = r.echoes.filter((e) => e.screenId === screenId && (e.choiceId === choiceId || e.sibling === choiceId));
  if (!decides && redone === undefined && echoes.length === 0) return null;
  return (
    <span className={p.conds} data-role="choice-weights">
      {decides && <Chip label="decides" tone="violet" casing="lower" name={`${choiceId} decides which endings stay reachable`} />}
      {echoes.map((e) => {
        const other = e.choiceId === choiceId ? e.sibling : e.choiceId;
        return <Chip key={other} label="echo" value={other} tone="amber" casing="lower" ghost={x.settled.includes(readingKey(e))} name={`${choiceId} echoes ${other}`} />;
      })}
      {redone !== undefined && <Chip label="re-done" value={`${redone.positions}/${redone.open}`} tone="amber" casing="lower" ghost={x.settled.includes(readingKey(redone))} name={`${choiceId} re-done where all it sets holds, at ${redone.positions} of ${redone.open} positions`} />}
    </span>
  );
}
