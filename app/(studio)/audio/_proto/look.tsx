"use client";
// TODO(prototype, 2026-11-22): consolidate audio-entry looks - THROWAWAY switcher (spark audio-compose-unify P0).
// One `look` in the address drives the overview cards and Compose's starters together, so a direction is judged
// across both screens. Deleted at consolidation with every losing variant.
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import s from "./look.module.css";

export const LOOKS = [
  { id: "a", name: "Console", sub: "glass tiles, room facts in the foot" },
  { id: "b", name: "Signal chain", sub: "the rooms as the path a track walks" },
  { id: "c", name: "Liner notes", sub: "sleeves, the work listed like a record" },
] as const;
export type Look = (typeof LOOKS)[number]["id"];

export function useLook(): Look {
  const v = useSearchParams().get("look");
  return v === "b" || v === "c" ? v : "a";
}

export function LookSwitch() {
  const look = useLook();
  const router = useRouter();
  const path = usePathname();
  const q = useSearchParams();
  const go = (id: Look): void => {
    const next = new URLSearchParams(q.toString());
    next.set("look", id);
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };
  return (
    <div className={s.bar} role="tablist" aria-label="prototype look">
      {LOOKS.map((l) => (
        <button key={l.id} type="button" role="tab" aria-selected={look === l.id} className={s.tab} onClick={() => go(l.id)}>
          <b>{l.name}</b> <span>{l.sub}</span>
        </button>
      ))}
    </div>
  );
}
