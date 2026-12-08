"use client";
/* eslint-disable @next/next/no-img-element -- the package runs outside Next, on addresses its host resolved */

import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from "react";

import { centre } from "../input/nav.ts";
import type { PageView, Said, ShellItem } from "../shell/pages.ts";
import type { Device } from "../shell/skin.ts";
import { formOf } from "../shell/skin.ts";
import { keepPressable } from "../shells/keep.ts";
import { SAY } from "../words.ts";

// EVERY PAGE AROUND THE STORY, AS ONE TREE (spark game-engine WP-B2): the elements, classes, attributes and properties of
// @gt/domain/gameShell SHELL_TREE and no others, for every page alike. It places nothing: the sheets do (../shells). What an
// item is called, how it is taken and how the focus comes back is here, where no stylesheet can lose it.
//
// ONE ITEM IS IN HAND, the one that has the focus. Where an item is a moment to look at - a save, a passage, an ending - the
// first press takes it in hand and the next takes it. In a menu one press is enough, unless the sheet opens the item as
// it comes to hand (it changed size under the press): then it has only just shown what it is.

export type ShellActs = {
  readonly hold: (id: string) => void;
  readonly take: (id: string) => void;
  readonly setPref: (id: string, at: number) => void;
  readonly back: () => void;
};
export type ShellProps = {
  readonly ref: RefObject<HTMLElement | null>;
  readonly view: PageView;
  readonly device: Device;
  readonly still: boolean;
  readonly skin: Readonly<Record<string, string>>;
  /** The item to open on; absent = where the page starts. */
  readonly hand?: string | undefined;
  /** The item in hand as a still preview says it, where nothing has the focus; absent = the focus says. */
  readonly at?: number | undefined;
  /** Nothing stands over it: the item in hand has the focus. */
  readonly live: boolean;
  /** The game's sheet, so what it takes away is looked for again when it changes. */
  readonly sheet?: string | undefined;
  readonly acts: ShellActs;
};

/** The buttons each target uses: a pad's, a keyboard's, a thumb's. */
const CAPS: Readonly<Record<Device, { readonly ok: string; readonly back: string }>> = { tv: { ok: "A", back: "B" }, desktop: { ok: "Enter", back: "Esc" }, phone: { ok: "", back: "‹" } };

const there = (on: boolean): "" | undefined => (on ? "" : undefined);
const words = (cls: string, text: string | undefined): ReactNode => (text === undefined || text === "" ? null : <span className={cls}>{text}</span>);
const line = (s: Said): ReactNode => (
  <>
    {words("speaker", s.speaker)}
    <span className="text">{s.text}</span>
  </>
);

/** A new picture dissolves in over the last. */
function Scene({ src }: { readonly src: string | undefined }) {
  const [shown, setShown] = useState<{ readonly now: string | undefined; readonly was: string | undefined }>({ now: src, was: undefined });
  if (shown.now !== src) setShown({ now: src, was: shown.now });
  return (
    <div className="scene" aria-hidden="true">
      {[...new Set([shown.was, shown.now])].map((s) => (s === undefined ? null : <img key={s} src={s} alt="" />))}
    </div>
  );
}

function Inside({ x, view, onStep }: { readonly x: ShellItem; readonly view: PageView; readonly onStep: (k: number) => void }) {
  return (
    <>
      {x.pic !== undefined && <img className="pic" src={x.pic} alt="" loading="lazy" draggable={false} />}
      {(view.page === "menu" || view.page === "prefs") && view.here !== undefined && <img className="here" src={view.here} alt="" draggable={false} />}
      {view.page === "prefs" && view.here !== undefined && <img className="lit" src={view.here} alt="" draggable={false} />}
      <span className="words">
        {words("mark", x.mark)}
        {words("label", x.label)}
        {words("note", x.note)}
        {x.said?.map((s, i) => (
          <span key={i} className="said">
            {line(s)}
          </span>
        ))}
        {words("chose", x.chose)}
        {x.facts?.map((f, i) => (
          <span key={i} className="fact">
            {f}
          </span>
        ))}
        {x.steps !== undefined && words("value", x.steps[x.on ?? 0])}
      </span>
      {x.steps !== undefined && (
        <span className="steps" aria-hidden="true">
          {x.steps.map((w, k) => (
            <span
              key={w}
              className="step"
              data-on={there(k === x.on)}
              onClick={(e) => {
                e.stopPropagation();
                onStep(k);
              }}
            />
          ))}
        </span>
      )}
    </>
  );
}

export function Shell({ ref: root, view, device, still, skin, hand, at: said, live, sheet, acts }: ShellProps) {
  const pressed = useRef<{ readonly in: boolean; readonly w: number; readonly h: number }>({ in: false, w: 0, h: 0 });
  const held = view.items.findIndex((x) => x.id === hand);
  const [chosen, setAt] = useState(held < 0 ? view.start : held);
  const at = Math.min(said ?? chosen, Math.max(0, view.items.length - 1));
  const inHand = view.items[at];

  useLayoutEffect(() => {
    const around = root.current?.parentNode;
    if (around !== null && around !== undefined) keepPressable(around);
  }, [root, at, sheet, device, view]);
  useLayoutEffect(() => {
    if (live) root.current?.querySelector<HTMLElement>(".item[data-in] .press")?.focus({ preventScroll: true });
  }, [root, live]);

  // The item in hand stands in the middle of a list that scrolls, again once it has finished opening.
  useLayoutEffect(() => {
    const list = root.current?.querySelector<HTMLElement>(".items");
    const item = list?.querySelector<HTMLElement>(".item[data-in]");
    if (list === null || list === undefined || item === null || item === undefined) return;
    const settle = (e: TransitionEvent): void => (e.target === item ? centre(list, item, still) : undefined);
    centre(list, item, still);
    list.addEventListener("transitionend", settle);
    return () => list.removeEventListener("transitionend", settle);
  }, [root, at, still, device]);

  const take = (x: ShellItem): void => (x.steps === undefined ? acts.take(x.id) : acts.setPref(x.id, ((x.on ?? 0) + 1) % x.steps.length));
  const onClick = (x: ShellItem, i: number) => (e: MouseEvent<HTMLElement>): void => {
    // A key's or a pad's click has no detail: it lands on what already has the focus.
    if (e.detail === 0 || pressed.current.in) return take(x);
    if (view.page !== "title" && view.page !== "menu") return;
    const el = e.currentTarget;
    const was = pressed.current;
    requestAnimationFrame(() => requestAnimationFrame(() => (i === at || (Math.abs(el.offsetWidth - was.w) <= 1 && Math.abs(el.offsetHeight - was.h) <= 1) ? take(x) : undefined)));
  };

  const caps = CAPS[device];
  const vars = { ...skin, "--n": String(view.items.length), "--at": String(at) } as CSSProperties;
  return (
    <section ref={root} className="shell" aria-label={view.name} data-page={view.page} data-form={formOf(device)} data-device={device} data-still={there(still)} style={vars}>
      <Scene src={inHand?.pic ?? view.here} />
      <div className="deco" aria-hidden="true">
        <i className="deco-1" />
        <i className="deco-2" />
        <i className="deco-3" />
      </div>
      <header className="head">
        <h1 className="name">{view.name}</h1>
        {words("count", view.count)}
      </header>
      {view.now !== undefined && <p className="now">{line(view.now)}</p>}
      <ul className="items" aria-label={view.name}>
        {view.items.map((x, i) => {
          const own = { "--i": String(i), "--off": String(i - at), ...(x.steps === undefined ? {} : { "--level": String((x.on ?? 0) / Math.max(1, x.steps.length - 1)) }) } as CSSProperties;
          const bind = {
            className: "press",
            "aria-label": x.name,
            "data-id": x.id,
            tabIndex: i === at ? 0 : -1,
            onPointerDown: (e: MouseEvent<HTMLElement>) => {
              pressed.current = { in: i === at, w: e.currentTarget.offsetWidth, h: e.currentTarget.offsetHeight };
            },
            onFocus: () => {
              setAt(i);
              acts.hold(x.id);
            },
            onClick: onClick(x, i),
          };
          return (
            <li key={x.id} className="item" style={own} data-in={there(i === at)} data-blank={there(x.blank === true)} data-kind={x.kind} data-none={there(x.steps !== undefined && x.on === 0)}>
              {x.steps === undefined ? (
                <button type="button" {...bind}>
                  <Inside x={x} view={view} onStep={() => undefined} />
                </button>
              ) : (
                <div {...bind} role="slider" aria-valuemin={0} aria-valuemax={x.steps.length - 1} aria-valuenow={x.on ?? 0} aria-valuetext={x.steps[x.on ?? 0]}>
                  <Inside x={x} view={view} onStep={(k) => acts.setPref(x.id, k)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="cues">
        {view.ok !== undefined && device !== "phone" && inHand !== undefined && (inHand.blank !== true || view.page === "save") ? (
          <button type="button" tabIndex={-1} onClick={() => take(inHand)} aria-label={`${view.ok}: ${inHand.name}`}>
            <i>{caps.ok}</i>
            <span>{view.ok}</span>
          </button>
        ) : null}
        {view.back && (
          <button type="button" onClick={acts.back} aria-label={SAY.back}>
            <i>{caps.back}</i>
            <span>{SAY.back}</span>
          </button>
        )}
      </div>
    </section>
  );
}
