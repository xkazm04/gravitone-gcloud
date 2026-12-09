"use client";

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";

import type { Profile } from "@gt/domain/gameSave";

import type { PlayerGame } from "../../game.ts";
import { commandOf, type Command } from "../../input/commands.ts";
import { boxOf, centre, focusedIn, nearestThat } from "../../input/nav.ts";
import { actWord, KIND_NAMES } from "../../words.ts";

import { FLOW_CSS } from "./flow.css.ts";
import { flowLayout, openingOf, type FlowMap, type FlowNode } from "./layout.ts";
import { FLOW_SAY, nodeName } from "./words.ts";

// THE FLOWCHART PAGE (spark game-mechanics WP-3, idea 5): every screen of the story as a cell on a map of acts and places,
// the seen ones lit with their titles, the rest dark shapes with no words, endings as diamonds. A lit cell in hand plays from
// there when the game allows it. Loaded lazily by the pause and title menus (WP-2 mounts it) inside the player's shadow
// root, under an element that carries the HUD's custom properties (../skin.ts); its classes are its own (./flow.css.ts),
// so a game's sheet written for SHELL_TREE leaves it whole.
//
// ONE NODE IS IN HAND, the one with the focus. Arrows, the stick and the d-pad move it to the nearest node that way
// (../../input/nav.ts); Enter or A takes it; Escape, Backspace or B closes. A pointer's first press takes a node in hand,
// the next on the same node takes it. A pad's commands reach the page through steerFlow, from the player's own pad loop.

export type FlowPageProps = {
  readonly game: PlayerGame;
  readonly profile: Profile;
  readonly marks: boolean;
  readonly playFrom: boolean;
  readonly onPlayFrom: (screenId: string) => void;
  readonly onClose: () => void;
};

/** The map's width in cells for a frame of this shape: a wide frame reads across, a tall one down. */
const widthFor = (el: HTMLElement | null): number => {
  const r = el?.getBoundingClientRect();
  return r === undefined || r.width === 0 ? 36 : r.width >= r.height ? 36 : 14;
};
const isDir = (c: Command): c is "left" | "right" | "up" | "down" => c === "left" || c === "right" || c === "up" || c === "down";

/** A command on the flowchart page under `root`: a direction moves the node in hand, take takes it. Answers whether it was
 *  the page's; back and pause are the caller's (its onClose). */
export function steerFlow(root: Element | null, c: Command): boolean {
  const all = [...(root?.querySelectorAll<HTMLElement>(".node") ?? [])];
  const first = all[0];
  if (root === null || first === undefined) return false;
  const now = focusedIn(first);
  const held = all.find((x) => x === now) ?? root.querySelector<HTMLElement>(".node[data-in]") ?? first;
  if (c === "take") {
    held.click();
    return true;
  }
  if (!isDir(c)) return false;
  const at = all.indexOf(held);
  const to = now === held ? all[nearestThat(c, all.map(boxOf), at) ?? at] : held;
  to?.focus({ preventScroll: true });
  return true;
}

const still = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const there = (on: boolean): "" | undefined => (on ? "" : undefined);
const vars = (v: Readonly<Record<string, number>>): CSSProperties => Object.fromEntries(Object.entries(v).map(([k, n]) => [`--${k}`, String(n)])) as CSSProperties;

/** A road from one cell's middle to another's, bowed to the left of its way so it clears the cells between two neighbours. */
export function curveOf(a: Pick<FlowNode, "x" | "y">, b: Pick<FlowNode, "x" | "y">): string {
  const [x1, y1, x2, y2] = [a.x + 0.5, a.y + 0.5, b.x + 0.5, b.y + 0.5];
  const [dx, dy] = [x2 - x1, y2 - y1];
  const len = Math.hypot(dx, dy) || 1;
  const bow = Math.min(1.4, 0.2 * len + 0.25);
  const [cx, cy] = [(x1 + x2) / 2 + (dy / len) * bow, (y1 + y2) / 2 - (dx / len) * bow];
  const r = (n: number): string => String(Math.round(n * 100) / 100);
  return `M${r(x1)} ${r(y1)}Q${r(cx)} ${r(cy)} ${r(x2)} ${r(y2)}`;
}

/** With marks on, a road no earlier run took between two seen screens is drawn dashed. */
function Edges({ map, at, marks }: { readonly map: FlowMap; readonly at: ReadonlyMap<string, FlowNode>; readonly marks: boolean }) {
  return (
    <svg className="edges" viewBox={`0 0 ${map.width} ${map.height}`} preserveAspectRatio="none" aria-hidden="true">
      {map.edges.map((e) => {
        const [a, b] = [at.get(e.from), at.get(e.to)];
        return a === undefined || b === undefined ? null : <path key={`${e.from}>${e.to}`} data-new={there(marks && !e.taken)} d={curveOf(a, b)} />;
      })}
    </svg>
  );
}

export function FlowPage({ game, profile, marks, playFrom, onPlayFrom, onClose }: FlowPageProps) {
  const root = useRef<HTMLElement>(null);
  const roam = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  const [width, setWidth] = useState(36);
  const map = useMemo(() => flowLayout(game, profile, width), [game, profile, width]);
  const byId = useMemo(() => new Map(map.nodes.map((n) => [n.id, n])), [map]);
  const placeName = useMemo(() => new Map(map.places.map((p) => [`${p.act} ${p.placeId}`, p.name])), [map]);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const at = chosen !== undefined && byId.has(chosen) ? chosen : openingOf(map, profile, game.start);
  const held = at === undefined ? undefined : byId.get(at);
  const heldPlace = held === undefined ? undefined : placeName.get(`${held.act} ${held.placeId}`);
  const canPlay = playFrom && held?.lit === true;

  useLayoutEffect(() => setWidth(widthFor(roam.current)), []);
  useLayoutEffect(() => {
    const el = root.current?.querySelector<HTMLElement>(".node[data-in]");
    if (el === null || el === undefined) return;
    el.focus({ preventScroll: true });
    if (roam.current !== null) centre(roam.current, el, still());
  }, [at, map]);

  const take = (n: FlowNode): void => (playFrom && n.lit ? onPlayFrom(n.id) : undefined);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    const c = commandOf(e);
    if (c === undefined) return;
    const mine = c === "back" || c === "pause" ? (onClose(), true) : steerFlow(root.current, c);
    if (!mine) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onClick = (n: FlowNode) => (e: MouseEvent<HTMLButtonElement>): void => {
    // A key's or a pad's click has no detail: it lands on the node in hand. A pointer takes only what it already held.
    if (e.detail === 0 || pressed.current) take(n);
  };

  const ended = map.endings.all > 0;
  return (
    <section ref={root} className="flow" data-page="flow" data-still={there(still())} aria-label={FLOW_SAY.name} onKeyDown={onKeyDown}>
      <style>{FLOW_CSS}</style>
      <header className="flow-head">
        <h1 className="flow-name">{FLOW_SAY.name}</h1>
        <span className="flow-count" aria-label={`${map.lit} / ${map.nodes.length}`}>{`${map.lit} / ${map.nodes.length}`}</span>
        {ended && <span className="flow-count flow-ends">{`${map.endings.met} / ${map.endings.all} ${FLOW_SAY.endings}`}</span>}
      </header>
      <div ref={roam} className="roam">
        <div className="map" style={vars({ w: map.width, h: map.height })}>
          <Edges map={map} at={byId} marks={marks} />
          {map.acts.map((a) => (
            <div key={a.act} className="act" role="group" aria-label={actWord(a.act)} style={vars({ y: a.y, h: a.h })}>
              <span className="act-name" aria-hidden="true">
                {actWord(a.act)}
                <span className="act-count">{`${a.lit} / ${a.all}`}</span>
              </span>
              {map.places
                .filter((p) => p.act === a.act)
                .map((p) => (
                  <div key={p.placeId} className="place" role="group" aria-label={p.name ?? FLOW_SAY.unseen} data-lit={there(p.lit > 0)} style={vars({ x: p.x, y: p.y - a.y, w: p.w, h: p.h })}>
                    <span className="place-name" aria-hidden="true">
                      {p.name}
                    </span>
                    {map.nodes
                      .filter((n) => n.act === a.act && n.placeId === p.placeId)
                      .map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="node"
                          data-id={n.id}
                          data-lit={there(n.lit)}
                          data-ending={n.ending?.kind}
                          data-met={there(n.ending?.name !== undefined)}
                          data-in={there(n.id === at)}
                          tabIndex={n.id === at ? 0 : -1}
                          aria-label={nodeName(n, p.name)}
                          aria-disabled={playFrom && n.lit ? undefined : true}
                          style={vars({ x: n.x - p.x, y: n.y - p.y })}
                          onPointerDown={() => {
                            pressed.current = n.id === at;
                          }}
                          onFocus={() => setChosen(n.id)}
                          onClick={onClick(n)}
                        >
                          {n.title !== undefined && <span className="node-label">{n.title}</span>}
                        </button>
                      ))}
                  </div>
                ))}
            </div>
          ))}
        </div>
      </div>
      <p className="held" data-dark={there(held?.lit !== true)} aria-hidden="true">
        {held !== undefined && <span className="held-mark">{[actWord(held.act), held.lit ? heldPlace : undefined].filter((w) => w !== undefined).join(" · ")}</span>}
        {held !== undefined && <span className="held-label">{held.title ?? FLOW_SAY.unseen}</span>}
        {held?.ending !== undefined && <span className="held-note">{held.ending.name === undefined ? FLOW_SAY.ending : `${KIND_NAMES[held.ending.kind]} · ${FLOW_SAY.ending}`}</span>}
      </p>
      <div className="flow-cues">
        {canPlay && held !== undefined && (
          <button type="button" tabIndex={-1} onClick={() => take(held)} aria-label={`${FLOW_SAY.playFrom}: ${held.title ?? held.id}`}>
            {FLOW_SAY.playFrom}
          </button>
        )}
        <button type="button" tabIndex={-1} onClick={onClose}>
          {FLOW_SAY.back}
        </button>
      </div>
    </section>
  );
}

export default FlowPage;
