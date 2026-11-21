"use client";

// LOOK C · LEDGER - the outline. The basin is one list grouped by province; every lane a row with its road, and a
// lane opened unfolds its pipelines in place (the other lanes stay, folded), each with its road and its controls.
// The right pane is always the timeline of the pipeline picked, or the lane's facts until one is.

import { Fragment } from "react";

import { cx } from "../../ui/kit.tsx";
import { useCanvasStore } from "../../useCanvas.ts";
import { focusLane, openPipe } from "../acts.ts";
import { Controls } from "../Controls.tsx";
import { Detail } from "../Detail.tsx";
import { Segs } from "../Segs.tsx";
import type { Lane } from "../model.ts";
import g from "./ledger.module.css";
import type { LookProps } from "./props.ts";

function groupsOf(lanes: readonly Lane[]): [string, Lane[]][] {
  const m = new Map<string, Lane[]>();
  for (const ln of lanes) m.set(ln.group, [...(m.get(ln.group) ?? []), ln]);
  return [...m];
}

export function LedgerLook({ lanes, lane, pipes, item }: LookProps) {
  const st = useCanvasStore();
  const open = lanes.find((ln) => ln.river === lane) ?? null;
  return (
    <div className={g.ledger}>
      <ol className={g.tree} aria-label="lanes">
        {groupsOf(lanes).map(([group, ls]) => (
          <Fragment key={group}>
            <li className={g.group} aria-hidden="true">
              {group}
            </li>
            {ls.map((ln) => {
              const on = ln.river === lane;
              return (
                <li key={ln.river.key} className={cx(g.lane, on && g.open)}>
                  <button type="button" className={g.laneRow} aria-expanded={on} onClick={() => focusLane(st, on ? null : ln.river.key)}>
                    <span className={g.caret} aria-hidden="true">{on ? "▾" : "▸"}</span>
                    <span className={g.laneName}>{ln.name}</span>
                    <span className={g.count}>{`${ln.kept}/${ln.n}`}</span>
                    <Segs segs={ln.segs} size="sm" />
                  </button>
                  {on && (
                    <ol className={g.pipes}>
                      {(pipes ?? []).map((p) => (
                        <li key={p.id} className={cx(g.pipe, p.item !== null && p.item === item && g.on)}>
                          <button type="button" className={g.pipeName} onClick={() => openPipe(st, p.item?.id ?? null, p.production)}>
                            {p.label}
                          </button>
                          <Segs segs={p.segs} size="sm" />
                          <Controls pipe={p} />
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              );
            })}
          </Fragment>
        ))}
      </ol>
      <aside className={g.pane}>
        {item !== null ? (
          <Detail it={item} />
        ) : open !== null ? (
          <section className={g.facts} aria-label={`${open.name}: facts`}>
            <h3>{open.name}</h3>
            <Segs segs={open.segs} size="lg" names counts />
            <dl>
              <dt>pieces</dt>
              <dd>{open.n}</dd>
              <dt>kept</dt>
              <dd>{open.kept}</dd>
              <dt>waiting</dt>
              <dd>{open.waiting}</dd>
              <dt>making</dt>
              <dd>{open.making}</dd>
              <dt>failed</dt>
              <dd>{open.failed}</dd>
            </dl>
          </section>
        ) : (
          <div className={g.empty} aria-hidden="true" />
        )}
      </aside>
    </div>
  );
}
