"use client";

// THE GAME'S HEAD (winner room.css 123-144, room.js 174-185 and 305-340): the title, the game's figures, find over
// titles, lines, places and roles (each hit with its picture), and the stage's scale.
import { memo, useId, useMemo, useState, type ReactNode, type RefObject } from "react";

import { Field } from "@gt/ui/components/field/Field.tsx";

import { find } from "./model.ts";
import { Picture } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import { fmt, roman } from "./words.ts";
import h from "./head.module.css";

/** `text` with the first `tok` marked, cut to a window around it. */
function marked(text: string, tok: string): ReactNode {
  const i = text.toLowerCase().indexOf(tok);
  if (i < 0 || tok === "") return text.slice(0, 90);
  const a = Math.max(0, i - 30);
  return (
    <>
      {a > 0 ? "…" : ""}
      {text.slice(a, i)}
      <mark>{text.slice(i, i + tok.length)}</mark>
      {text.slice(i + tok.length, i + tok.length + 60)}
    </>
  );
}

function Find({ inputRef }: { readonly inputRef: RefObject<HTMLInputElement | null> }) {
  const { m, picture, select } = useRoom();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const list = useId();
  const res = useMemo(() => find(m, q), [m, q]);
  const tok = q.trim().toLowerCase().split(/\s+/)[0] ?? "";
  const go = (id: string): void => {
    select(id, "centre");
    setOpen(false);
    inputRef.current?.blur();
  };
  const shown = open && q.trim() !== "";
  return (
    <div className={h.search}>
      <svg className={h.lens} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="6" />
        <path d="M20 20l-4.5-4.5" />
      </svg>
      <Field
        label="Find a screen"
        value={q}
        onChange={(v) => {
          setQ(v);
          setAt(0);
          setOpen(true);
        }}
        placeholder="Screen, line, role, place"
        type="search"
        skin={h.input}
        inputRef={inputRef}
        autoComplete="off"
        combobox={{ expanded: shown, controls: list, active: shown && res.hits[at] !== undefined ? `${list}-${at}` : undefined }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const n = res.hits.length;
            if (n > 0) setAt((at + (e.key === "ArrowDown" ? 1 : -1) + n) % n);
          } else if (e.key === "Enter") {
            e.preventDefault();
            const hit = res.hits[at];
            if (hit !== undefined) go(hit.id);
          } else if (e.key === "Escape") {
            setQ("");
            setOpen(false);
            e.currentTarget.blur();
          }
        }}
      />
      <kbd className={h.cap}>/</kbd>
      <div className={h.results} id={list} role="listbox" aria-label="Screens found" hidden={!shown}>
        {res.hits.map((hit, k) => {
          const s = m.screen.get(hit.id);
          if (s === undefined) return null;
          const line = hit.inTitle ? undefined : s.lines.find((l) => l.text.toLowerCase().includes(tok));
          return (
            <button
              key={hit.id}
              id={`${list}-${k}`}
              type="button"
              role="option"
              aria-selected={k === at}
              className={h.res}
              onMouseDown={(e) => {
                e.preventDefault();
                go(hit.id);
              }}
            >
              <Picture pic={picture(hit.id)} width={320} alt="" className={h.resPic} />
              <span className={h.resText}>
                <span className={h.resTitle}>
                  <span className={h.resId}>{hit.id}</span>
                  {hit.inTitle ? marked(s.title, tok) : s.title}
                </span>
                <span className={h.resSnip}>
                  {hit.inTitle ? (
                    `act ${roman(m.room.get(hit.id)?.act ?? 1)} · ${m.locationName(s.locationId)}`
                  ) : line !== undefined ? (
                    <>
                      {m.roleName(line.roleId)}: {marked(line.text, tok)}
                    </>
                  ) : (
                    marked(s.happens, tok)
                  )}
                </span>
              </span>
            </button>
          );
        })}
        <div className={h.none}>{res.hits.length === 0 ? `nothing matches “${q.trim()}”` : `${res.hits.length} of ${res.total}`}</div>
      </div>
    </div>
  );
}

export const Head = memo(function Head({ findRef, onZoom }: { readonly findRef: RefObject<HTMLInputElement | null>; readonly onZoom: (dir: 1 | -1) => void }) {
  const { m } = useRoom();
  const v = m.view;
  const e = v.departments.endings;
  const endings = e.bad + e.good + e.neutral;
  return (
    <header className={h.head}>
      <h1 className={h.title} data-role="game-title">
        {v.game.title}
      </h1>
      <div className={h.facts}>
        <span className={h.fact}>
          <b>{fmt(v.screens.length)}</b> screens
        </span>
        <span className={h.fact}>
          <b>{v.acts.length}</b> acts
        </span>
        <span className={h.fact}>
          <b>{fmt(v.departments.choices)}</b> choices
        </span>
        <span className={h.fact} data-opt="">
          <b>{v.longest}</b> longest path
        </span>
        <span className={h.fact} data-opt2="">
          <b>{endings}</b> endings <span data-kind="bad">{e.bad}</span>·<span data-kind="neutral">{e.neutral}</span>·<span data-kind="good">{e.good}</span>
        </span>
        <span className={h.fact} data-opt="">
          <b>{v.departments.flags}</b> flags
        </span>
        {v.readOnly !== undefined && (
          <span className={h.fact} data-owner="">
            from <b>{v.readOnly.ownerName ?? v.readOnly.owner}</b>
          </span>
        )}
      </div>
      <div className={h.right}>
        <Find inputRef={findRef} />
        <div className={h.zoom} role="group" aria-label="Stage scale">
          <button type="button" onClick={() => onZoom(-1)} aria-label="Smaller screens">
            −
          </button>
          <button type="button" onClick={() => onZoom(1)} aria-label="Larger screens">
            +
          </button>
        </div>
      </div>
    </header>
  );
});
