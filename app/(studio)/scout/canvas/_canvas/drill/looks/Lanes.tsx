"use client";

// LOOK A · LANES - the matrix. The basin is a table: a row per lane, a column per station of the family's road, the
// block in each cell coloured by what was achieved there and counting what stands past it. A lane's row pressed
// focuses it: the same columns, a row per pipeline, its controls at the row's end. A pipeline pressed opens its
// timeline under the matrix's header row, so the road it sits on stays in view.

import { FAMILIES } from "../../pipelines.ts";
import { cx } from "../../ui/kit.tsx";
import { useCanvasStore } from "../../useCanvas.ts";
import { focusLane, openPipe } from "../acts.ts";
import { Controls } from "../Controls.tsx";
import { Detail } from "../Detail.tsx";
import { stationShort } from "../Segs.tsx";
import type { Seg } from "../achieved.ts";
import d from "../drill.module.css";
import l from "./lanes.module.css";
import type { LookProps } from "./props.ts";

const TONE: Readonly<Record<Seg["tone"], string | undefined>> = { emerald: d.sEmerald, cyan: d.sCyan, amber: d.sAmber, rose: d.sRose, faint: d.sFaint, planned: d.sPlanned };

function Cells({ segs }: { readonly segs: readonly Seg[] }) {
  return (
    <>
      {segs.map((s) => {
        const n = s.passed + s.making + s.waiting + s.failed;
        return (
          <td key={s.station.id} className={l.cell}>
            <i className={cx(d.blk, l.blk, TONE[s.tone])} aria-label={`${s.station.name}: ${s.passed} past, ${s.waiting} waiting`}>
              {n > 0 ? n : ""}
            </i>
          </td>
        );
      })}
    </>
  );
}

export function LanesLook({ basin, lanes, lane, pipes, item }: LookProps) {
  const st = useCanvasStore();
  const stations = FAMILIES[basin.key].stations;
  if (item !== null) return <Detail it={item} />;
  return (
    <table className={l.matrix}>
      <thead>
        <tr>
          <th className={l.name}>{lane === null ? `${lanes.length} lanes` : `${pipes?.length ?? 0} pipelines`}</th>
          {stations.map((s) => (
            <th key={s.id} className={cx(l.station, !s.exists && l.planned)} title={`${s.name} · ${s.tool}`}>
              {stationShort(s.name)}
            </th>
          ))}
          <th className={l.end} />
        </tr>
      </thead>
      <tbody>
        {lane === null
          ? lanes.map((ln) => (
              <tr key={ln.river.key} className={l.row} onClick={() => focusLane(st, ln.river.key)}>
                <th className={l.name} scope="row">
                  <button type="button" className={l.link} onClick={(e) => (e.stopPropagation(), focusLane(st, ln.river.key))}>
                    {ln.name}
                  </button>
                  <small>{`${ln.group} · ${ln.n} · ${ln.kept} kept${ln.waiting > 0 ? ` · ${ln.waiting} waiting` : ""}`}</small>
                </th>
                <Cells segs={ln.segs} />
                <td className={l.end}>{ln.river.paused ? "paused" : ""}</td>
              </tr>
            ))
          : (pipes ?? []).map((p) => (
              <tr key={p.id} className={l.row}>
                <th className={l.name} scope="row">
                  <button type="button" className={l.link} onClick={() => openPipe(st, p.item?.id ?? null, p.production)}>
                    {p.label}
                  </button>
                  <small>{p.sub}</small>
                </th>
                <Cells segs={p.segs} />
                <td className={l.end}>
                  <Controls pipe={p} />
                </td>
              </tr>
            ))}
      </tbody>
    </table>
  );
}
