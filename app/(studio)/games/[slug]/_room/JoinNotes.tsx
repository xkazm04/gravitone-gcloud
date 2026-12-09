"use client";

// THE AGENT'S NOTES UNDER THE SCREEN (tiger S4), in Checks: per way into this join, the agent's verdict - fits, or misses -
// with the line it quotes and its reason, and the screen the way comes from, pressed to take it in hand. The notes are read
// once per game as last written (../_actions/joins.ts, imported when first called: a static import would carry its zod door
// into the browser). A note whose words moved is gone from the answer, so nothing here goes stale.
import { useEffect, useSyncExternalStore } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";

import type { JoinNotesRead } from "../_actions/joins.ts";
import { SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import k from "./joins.module.css";

const HELD = new Map<string, JoinNotesRead>();
const asked = new Map<string, string>();
const subs = new Set<() => void>();
const subscribe = (fn: () => void): (() => void) => {
  subs.add(fn);
  return () => subs.delete(fn);
};

async function read(slug: string, updatedAt: string): Promise<void> {
  if (asked.get(slug) === updatedAt) return;
  asked.set(slug, updatedAt);
  const r = await import("../_actions/joins.ts").then((a) => a.joinNotesAction({ slug })).catch(() => /* drop: an unread list draws nothing; the next game version asks again */ undefined);
  if (r?.ok !== true || asked.get(slug) !== updatedAt) return;
  HELD.set(slug, r.value);
  for (const fn of subs) fn();
}

/** The notes on the ways into one screen. */
export function JoinNotes({ id }: { readonly id: string }) {
  const { m, select } = useRoom();
  const g = m.view.game;
  useEffect(() => void read(g.slug, g.updatedAt), [g.slug, g.updatedAt]);
  const held = useSyncExternalStore(subscribe, () => HELD.get(g.slug), () => undefined);
  const here = (held?.notes ?? []).filter((n) => n.screenId === id);
  if (here.length === 0) return null;
  const misses = here.filter((n) => n.verdict === "misses").length;
  return (
    <div className={k.notes} data-role="join-notes">
      <SectionLabel variant="panel" text="Ways in, read" count={misses > 0 ? `${misses} of ${here.length} miss` : `${here.length} fit`} />
      {here.map((n) => {
        const from = n.way.split("/")[0] ?? "";
        const choiceId = (n.way.split("/")[1] ?? "").replace(/:fail$/, "");
        const label = m.screen.get(from)?.choices.find((c) => c.id === choiceId)?.label ?? n.way;
        return (
          <div key={n.way} className={k.note} data-verdict={n.verdict}>
            <div className={k.head}>
              <button type="button" className={k.way} onClick={() => select(from, "centre")} aria-label={`${from} ${m.screen.get(from)?.title ?? ""}`}>
                <span className={k.from}>{from}</span> “{label}”{n.way.endsWith(":fail") && " · fail"}
              </button>
              <Chip label={n.verdict} tone={n.verdict === "misses" ? "rose" : "emerald"} casing="lower" />
            </div>
            <q className={k.quote}>{n.quote}</q>
            <span className={k.reason}>{n.reason}</span>
          </div>
        );
      })}
    </div>
  );
}
