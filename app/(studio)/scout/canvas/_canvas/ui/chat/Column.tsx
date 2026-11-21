"use client";

// THE CONVERSATION COLUMN (spark canvas-agent) - the right-hand column the legend left: the person's lines and the
// agent's cards, under the header and ending above the minimap (above a desk's top edge too). While it shows it
// covers st.ui.chatR of the map, so the camera frames what is left; the item sheet slides over it (the sheet is the
// right panel already) and closing the sheet shows it again. Under 920px it folds to a chip that opens it over the
// map. Empty, it is not drawn: the composer is the whole of an empty conversation.

import { useEffect, useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { AgentTurn, CanvasTurn, ViewOp } from "../../../_agent/kinds.ts";
import type { CanvasStore } from "../../store.ts";
import { cx } from "../kit.tsx";
import { columnBottom } from "./layout.ts";
import { Pieces } from "./pieces.tsx";
import type { Thread } from "./useThread.ts";
import c from "./chat.module.css";

const NARROW = "(max-width: 920px)";

/** An op this scene could not apply, as its own words. */
const opWords = (op: ViewOp): string => {
  switch (op.op) {
    case "locate":
      return `locate ${op.place.id}`;
    case "surface":
      return `${op.surface}${op.place === undefined ? "" : ` ${op.place.id}`}${op.production === undefined ? "" : ` ${op.production}`}`;
    case "node":
      return `${op.production} ${op.node ?? ""}`.trim();
    case "swap-preview":
      return `swap ${op.production} → ${op.core}`;
    default:
      return op.op;
  }
};

/** What the column covers of the map's right edge, for the camera; an open sheet keeps its own. */
function cover(st: CanvasStore, w: number): void {
  st.ui.chatR = w;
  if (!st.ui.sheetOpen) st.ui.inset.r = w;
  st.changed("camera");
}

function AgentCard({ st, thread, turn }: { readonly st: CanvasStore; readonly thread: Thread; readonly turn: AgentTurn }) {
  const skipped = thread.skipped.get(turn.id) ?? [];
  const ops = turn.view ?? [];
  return (
    <article className={c.agent} data-role="agent-turn" aria-label="agent">
      <Pieces ctx={{ st, thread, turn }} />
      {(ops.length > 0 || skipped.length > 0) && (
        <div className={c.foot}>
          {ops.length > 0 && <Chip label="show" value={ops.length} casing="lower" onPress={() => thread.show(turn)} name={`show again: ${ops.map(opWords).join(", ")}`} />}
          {skipped.length > 0 && (
            <span className={c.skipped} aria-label={`not on this map: ${skipped.map(opWords).join(", ")}`}>
              {skipped.map(opWords).join(" · ")}
            </span>
          )}
        </div>
      )}
    </article>
  );
}

function Turn({ st, thread, t }: { readonly st: CanvasStore; readonly thread: Thread; readonly t: CanvasTurn }) {
  if (t.from === "agent") return <AgentCard st={st} thread={thread} turn={t} />;
  // A press on a proposal is the card's outcome chip; it draws no line of its own.
  if (t.text === undefined) return null;
  const waiting = thread.waiting === t.id;
  return (
    <p className={c.user} data-role="user-turn">
      <span>{t.text}</span>
      {waiting && <span className={c.pending} role="status" aria-label="waiting for an answer" />}
    </p>
  );
}

export function Column({ st, thread }: { readonly st: CanvasStore; readonly thread: Thread }) {
  const el = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const shows = thread.turns.length > 0 || thread.error !== null;
  const docked = shows && !narrow;

  useEffect(() => {
    const m = matchMedia(NARROW);
    const on = (): void => setNarrow(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);

  // What the column covers of the map, for the camera; the open sheet covers at least as much.
  useEffect(() => {
    const e = el.current;
    const set = (w: number): void => cover(st, w);
    if (!docked || e === null) {
      set(0);
      return;
    }
    const measure = (): void => set(e.offsetWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(e);
    return () => {
      ro.disconnect();
      set(0);
    };
  }, [docked, st]);

  // The newest turn in view.
  const n = thread.turns.length;
  useEffect(() => {
    // After the frame lays the turns out (the column's height is set by the minimap's measure, a render later).
    const id = requestAnimationFrame(() => {
      const l = list.current;
      if (l !== null) l.scrollTop = l.scrollHeight;
    });
    return () => cancelAnimationFrame(id);
  }, [n, st.ui.mini.h]);

  if (!shows) return null;
  const sheet = st.ui.sheetOpen;
  const open = !narrow || unfolded;
  return (
    <>
      {narrow && (
        <span className={c.fold}>
          <Chip label="conversation" value={n} casing="lower" pressed={unfolded} onPress={() => setUnfolded(!unfolded)} />
        </span>
      )}
      <aside
        ref={el}
        data-role="chat"
        className={cx(c.column, narrow && c.over, !open && c.folded)}
        style={{ bottom: narrow ? `calc(${columnBottom(st)} + var(--h-touch) + var(--sp-loose))` : columnBottom(st) }}
        aria-label="Conversation"
        aria-hidden={sheet || !open}
        inert={sheet || !open}
      >
        <div className={c.head}>
          <span className={c.grow} />
          <Button label="new thread" size="sm" onPress={() => void thread.fresh()} />
        </div>
        {thread.error !== null && (
          <div className={c.err}>
            <ErrorLine message={thread.error} live />
          </div>
        )}
        <div ref={list} className={c.turns}>
          {thread.turns.map((t) => (
            <Turn key={t.id} st={st} thread={thread} t={t} />
          ))}
        </div>
      </aside>
    </>
  );
}
