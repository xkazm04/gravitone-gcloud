"use client";

// ONE FIELD OF THE STAGING, every value in sight (spark game-engine WP-E): the one in force is filled when it is
// the field's own, dashed when its location gives it, and outlined when nobody set it. On the row in hand each value wears its digit. `yours` marks what the owner decided
// and no rewrite moves; pressing it hands the field back.
import { useEffect, useRef, type ReactNode } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import kc from "@gt/ui/components/keycaps/Keycaps.module.css";

import type { Row } from "./stagingRows.ts";
import k from "./staging.module.css";

export type RowActs = { readonly set: (r: Row, value: string | null) => void; readonly handBack: (r: Row) => void; readonly locked: boolean };

export function StagingRow({ row: r, on, name, acts, onHand, face }: { readonly row: Row; readonly on: boolean; /** Whose field it is, for the group's name. */ readonly name: string; readonly acts: RowActs; readonly onHand: () => void; readonly face?: (value: string) => ReactNode }) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (on) box.current?.scrollIntoView({ block: "nearest" });
  }, [on]);
  const press = (value: string | null): void => {
    onHand();
    acts.set(r, value);
  };
  const cap = (n: number) => on && n <= 9 && <kbd className={kc.cap}>{n}</kbd>;
  return (
    <div ref={box} className={k.row} role="group" aria-label={`${name}, ${r.label}`} data-role="staging-row" data-key={r.key} data-on={on ? "" : undefined} onPointerDown={onHand}>
      <span className={k.label}>{r.label}</span>
      <span className={k.options}>
        {r.none !== undefined && (
          <button type="button" className={k.option} disabled={acts.locked} aria-pressed={r.from !== "own"} data-from={r.from === "location" ? "location" : undefined} onClick={() => press(null)}>
            {cap(0)}
            {r.none}
          </button>
        )}
        {r.options.map((o, i) => (
          <button key={o.value} type="button" className={k.option} disabled={acts.locked} aria-pressed={r.value === o.value && r.from !== "location"} data-from={r.value === o.value && r.from === "own" ? "own" : undefined} data-value={o.value} onClick={() => press(o.value)}>
            {cap(i + 1)}
            {face?.(o.value)}
            {o.label}
          </button>
        ))}
        {r.options.length === 0 && <span className={k.quiet}>no track yet</span>}
      </span>
      <span className={k.whose}>{r.owned && <Chip label="yours" tone="cyan" casing="lower" name={`hand ${r.label} of ${name} back to the agent`} {...(acts.locked ? {} : { onPress: () => acts.handBack(r) })} />}</span>
    </div>
  );
}
