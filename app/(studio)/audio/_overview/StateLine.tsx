// What is in a room now, said the same way by every look: a count as a Tally, the newest work by its title, or the
// room's honest absence (prototype audio-entry; hoisted so the three looks cannot drift).
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import type { RoomState } from "./states.ts";
import s from "./stateline.module.css";

export function StateLine({ state }: { readonly state: RoomState | null }) {
  if (state === null) return null;
  if (state.kind === "count")
    return (
      <span className={s.line} data-zero={state.value === 0 ? "" : undefined}>
        <Tally value={state.value} label={state.label} />
      </span>
    );
  if (state.kind === "latest")
    return (
      <span className={s.line}>
        <b className={s.title}>{state.title}</b>
        <span className={s.meta}>{state.meta}</span>
      </span>
    );
  return <span className={`${s.line} ${s.none}`}>{state.label}</span>;
}
