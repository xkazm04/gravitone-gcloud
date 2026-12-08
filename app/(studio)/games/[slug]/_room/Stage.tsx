"use client";

// THE ACT STAGE - most of the room, where the owner operates (the owner's second reason: "more space is dedicated
// for more important zoomed detail where I can operate"). Screens in columns by beat, joined by their choices; only
// the columns in view and two either side are mounted, so a 1,000-screen game costs what a 300-screen one does. The
// wheel scrolls along the story, ctrl+wheel scales it, a drag on the ground pans it; the room's light takes the
// colour of the screen in hand. The winner's free pan and zoom were dropped on purpose (NOTES.md), and stay dropped.
// A right press on a card, or the ContextMenu key / Shift+F10 on a focused one, opens @gt/ui's context menu on it:
// Play from here, the production page, the Look department. The press is taken by the tiles, not by each card, so
// the memoised cards stay untouched.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type RefObject } from "react";

import { opensMenu, type MenuItem } from "@gt/ui/components/context-menu/menu.ts";
import { keyPoint, useContextMenu, type MenuPoint } from "@gt/ui/components/context-menu/useContextMenu.tsx";

import { pictureUrl } from "../../_port/types.ts";
import { Card } from "./Card.tsx";
import { centreBeat, edgePath, layoutStage, mountWindow, scrollForBeat, viewBeats, type StageGeom } from "./geometry.ts";
import { matches, type Filter, type RoomModel } from "./model.ts";
import { useRoom, type StageCommands } from "./RoomContext.tsx";
import type { ViewStore } from "./viewStore.ts";
import { fmt, roman } from "./words.ts";
import st from "./stage.module.css";

type Here = { readonly act: number; readonly beats: string };

/** Where the stage stands - the act and the beats in view - read off the scroll store, so a scroll re-renders this
 *  pill and nothing else; the act alone goes up to the room (the column and the ribbon light it). */
function Pill({ m, view, sel, onHere }: { readonly m: RoomModel; readonly view: ViewStore; readonly sel: string; readonly onHere: (act: number) => void }) {
  const [here, setHere] = useState<Here>({ act: 1, beats: "" });
  const selAct = useRef(m.room.get(sel)?.act ?? 1);
  useEffect(() => {
    selAct.current = m.room.get(sel)?.act ?? 1;
  }, [m, sel]);
  useEffect(() => {
    let act = 0;
    return view.subscribe(() => {
      const { x, w, geom } = view.get();
      if (geom === null) return;
      const d = centreBeat(geom, x, w);
      const acts = m.view.acts;
      // Acts can share a beat (a branch numbered in a later block runs alongside): the screen in hand's act wins
      // among them, else the act that began latest.
      const holding = acts.filter((a) => d >= a.firstBeat && d <= a.lastBeat);
      const now = (holding.find((a) => a.act === selAct.current) ?? holding[holding.length - 1] ?? acts[d < 0 ? 0 : acts.length - 1])?.act ?? 1;
      const vb = viewBeats(geom, x, w);
      const beats = `beats ${Math.max(1, Math.ceil(vb.a + 0.5))}–${Math.min(m.maxBeat + 1, Math.floor(vb.b + 1.5))} of ${m.maxBeat + 1}`;
      setHere((p) => (p.act === now && p.beats === beats ? p : { act: now, beats }));
      if (now !== act) {
        act = now;
        onHere(now);
      }
    });
  }, [m, view, onHere]);
  return (
    <div className={st.pill} data-role="stage-act" aria-live="polite">
      Act {roman(here.act)} · {here.beats}
    </div>
  );
}

const Edges = memo(function Edges({ m, geom, a, b, sel, hover, filter }: { readonly m: RoomModel; readonly geom: StageGeom; readonly a: number; readonly b: number; readonly sel: string; readonly hover: string | null; readonly filter: Filter }) {
  const rest: ReactElement[] = [];
  const hot: ReactElement[] = [];
  const nums: ReactElement[] = [];
  for (const e of m.edges) {
    const bf = m.beat.get(e.from) ?? 0;
    const bt = m.beat.get(e.to) ?? 0;
    if (Math.max(bf, bt) < a || Math.min(bf, bt) > b) continue;
    const from = geom.boxes.get(e.from);
    const to = geom.boxes.get(e.to);
    if (from === undefined || to === undefined) continue;
    const d = edgePath(from, to);
    const key = `${e.from}:${e.index}`;
    const out = e.from === sel || e.from === hover;
    const into = e.to === sel || e.to === hover;
    const state = out ? "hot" : into ? "in" : filter !== null && !(matches(m, filter, e.from) && matches(m, filter, e.to)) ? "dim" : undefined;
    const path = <path key={key} d={d} data-gated={e.gated ? "" : undefined} data-state={state} />;
    if (out || into) hot.push(path);
    else rest.push(path);
    if (e.from === sel) {
      const x = to.x - 13;
      const y = to.y + to.ph / 2;
      nums.push(
        <g key={`n${key}`}>
          <circle className={st.badge} cx={x} cy={y} r={9} />
          <text className={st.badgeNo} x={x} y={y + 4} textAnchor="middle">
            {e.route ? "→" : e.index + 1}
          </text>
        </g>,
      );
    }
  }
  return (
    <svg className={st.edges} width={geom.width} height={geom.height} aria-hidden="true">
      {rest}
      {hot}
      {nums}
    </svg>
  );
});

/** The room's light: the screen in hand's picture, out of focus, cross-fading from the last one. */
function Haze({ src }: { readonly src: string | undefined }) {
  const [shown, setShown] = useState<{ now: string | undefined; was: string | undefined }>({ now: src, was: undefined });
  if (shown.now !== src) setShown({ now: src, was: shown.now });
  return (
    <div className={st.haze} aria-hidden="true">
      {shown.was !== undefined && <span key={`w${shown.was}`} className={st.hazeLayer} data-leaving="" style={{ backgroundImage: `url("${shown.was}")` }} />}
      {shown.now !== undefined && <span key={`n${shown.now}`} className={st.hazeLayer} style={{ backgroundImage: `url("${shown.now}")` }} />}
    </div>
  );
}

export const Stage = memo(function Stage({ view, cmdsRef, onHere }: { readonly view: ViewStore; readonly cmdsRef: RefObject<StageCommands | null>; readonly onHere: (act: number) => void }) {
  const { m, s, dispatch, picture, select, play } = useRoom();
  const cardMenu = useContextMenu("screen-menu");
  const scroller = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(0);
  const geom = useMemo(() => layoutStage(m.cols, s.z, Math.max(height, 240)), [m.cols, s.z, height]);
  const [win, setWin] = useState({ a: 0, b: Math.min(m.maxBeat, 8) });
  const [hover, setHover] = useState<string | null>(null);
  const geomAt = useRef(geom);
  const centre = useRef<number | null>(null);
  const frame = useRef(0);

  const sync = useCallback((): void => {
    const el = scroller.current;
    if (el === null) return;
    const g = geomAt.current;
    const x = el.scrollLeft;
    const w = el.clientWidth;
    view.set({ x, w, geom: g });
    centre.current = (x + w / 2 - g.padL) / g.cw;
    const next = mountWindow(g, x, w);
    setWin((p) => (p.a === next.a && p.b === next.b ? p : next));
  }, [view]);
  const schedule = useCallback((): void => {
    if (frame.current !== 0) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      sync();
    });
  }, [sync]);


  useEffect(() => {
    const el = scroller.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => {
      setHeight(el.clientHeight);
      schedule();
    });
    ro.observe(el);
    const wheel = (e: WheelEvent): void => {
      if (e.ctrlKey) {
        e.preventDefault();
        dispatch({ type: "zoom", dir: e.deltaY < 0 ? 1 : -1 });
        return;
      }
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY * 1.2;
        e.preventDefault();
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", wheel);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [dispatch, schedule]);

  // A new scale or height keeps the beat at the middle of the view where it was.
  useLayoutEffect(() => {
    const el = scroller.current;
    const was = centre.current;
    geomAt.current = geom;
    if (el !== null && was !== null) el.scrollLeft = Math.max(0, geom.padL + was * geom.cw - el.clientWidth / 2);
    schedule();
  }, [geom, schedule]);

  useEffect(() => {
    // A glide only when the target is near (forty columns, the winner's rule); a far jump lands at once, so the
    // screen is mounted and in hand the moment it is asked for.
    const toBeat = (d: number, smooth: boolean): void => {
      const el = scroller.current;
      if (el === null) return;
      const left = scrollForBeat(geomAt.current, d, el.clientWidth);
      const near = Math.abs(left - el.scrollLeft) < 40 * geomAt.current.cw;
      el.scrollTo({ left, behavior: smooth && near ? "smooth" : "auto" });
    };
    cmdsRef.current = {
      toBeat,
      centre: (id, smooth) => toBeat(m.beat.get(id) ?? 0, smooth),
      reveal: (id) => {
        const el = scroller.current;
        const box = geomAt.current.boxes.get(id);
        if (el === null || box === undefined) return;
        if (box.x < el.scrollLeft + 30 || box.x + box.w > el.scrollLeft + el.clientWidth - 30) toBeat(m.beat.get(id) ?? 0, true);
      },
    };
  }, [cmdsRef, m]);

  const sel = m.screen.has(s.sel) ? s.sel : m.start;
  const selOut = m.out.get(sel) ?? [];
  const selIn = m.inbound.get(sel) ?? [];
  const flag = s.filter?.kind === "flag" ? s.filter.id : null;
  const ids: string[] = [];
  for (let d = win.a; d <= win.b; d += 1) for (const id of m.cols[d] ?? []) ids.push(id);
  const pan = useRef<{ x: number; left: number } | null>(null);
  const menuOn = (card: HTMLElement, at: MenuPoint): void => {
    const id = card.dataset["id"];
    const sc = id === undefined ? undefined : m.screen.get(id);
    if (id === undefined || sc === undefined) return;
    select(id, "reveal");
    const items: readonly MenuItem[] = [
      { id: "play", label: "Play from here", tone: "cyan", onSelect: () => play(id) },
      { id: "stage", label: "Stage", onSelect: () => dispatch({ type: "desk", open: true }) },
      { id: "page", label: "Production page", onSelect: () => dispatch({ type: "open", id }) },
      { id: "look", label: "Look", onSelect: () => dispatch({ type: "lens", lens: "look" }) },
    ];
    cardMenu.open(`${id} · ${sc.title}`, items, at);
  };
  const cardOf = (t: EventTarget): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>("[data-role=screen-card]") : null);
  return (
    <div className={st.stage} data-role="stage" data-lens={s.lens}>
      <Haze src={pictureUrl(picture(sel), 320)} />
      <div
        ref={scroller}
        className={st.scroller}
        tabIndex={-1}
        onScroll={schedule}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target instanceof Element && e.target.closest("[data-role=screen-card]") !== null)) return;
          pan.current = { x: e.clientX, left: e.currentTarget.scrollLeft };
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.dataset["panning"] = "";
        }}
        onPointerMove={(e) => {
          if (pan.current !== null) e.currentTarget.scrollLeft = pan.current.left - (e.clientX - pan.current.x);
        }}
        onPointerUp={(e) => {
          pan.current = null;
          delete e.currentTarget.dataset["panning"];
        }}
        onPointerCancel={(e) => {
          pan.current = null;
          delete e.currentTarget.dataset["panning"];
        }}
      >
        <div className={st.spacer} style={{ width: geom.width }}>
          <Edges m={m} geom={geom} a={win.a} b={win.b} sel={sel} hover={hover} filter={s.filter} />
          <div className={st.marks} aria-hidden="true">
            {m.view.acts.map((a) => (
              <div key={a.act} className={st.mark} style={{ left: geom.padL + a.firstBeat * geom.cw }}>
                <span data-role="act-mark">
                  <b>Act {roman(a.act)}</b> · {a.screens} screens · {fmt(a.lines)} lines
                </span>
              </div>
            ))}
          </div>
          <div
            className={st.tiles}
            role="group"
            aria-label="Screens in view"
            onContextMenu={(e) => {
              const card = cardOf(e.target);
              if (card === null) return;
              e.preventDefault();
              card.focus({ preventScroll: true });
              menuOn(card, { x: e.clientX, y: e.clientY });
            }}
            onKeyDown={(e) => {
              const card = cardOf(e.target);
              if (card === null || card !== e.target || !opensMenu(e)) return;
              e.preventDefault();
              e.stopPropagation();
              menuOn(card, keyPoint(card));
            }}
          >
            {ids.map((id) => {
              const box = geom.boxes.get(id);
              if (box === undefined) return null;
              return <Card key={id} id={id} box={box} sel={id === sel} near={id !== sel && (selOut.includes(id) || selIn.some((e) => e.from === id))} dim={s.filter !== null && !matches(m, s.filter, id)} flag={flag} onHover={setHover} />;
            })}
          </div>
        </div>
      </div>
      <Pill m={m} view={view} sel={sel} onHere={onHere} />
      {cardMenu.menu}
    </div>
  );
});
