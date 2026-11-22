// What is in a room now (./roomState.ts), the card's foot: a count as a Tally, the newest work by its title, or the
// work's honest absence. No state (the read failed) is no line, and RoomCard then draws no foot.
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import type { RoomState } from "./roomState.ts";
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
