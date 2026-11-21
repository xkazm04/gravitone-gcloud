"use client";

// THE DRILL (prototype scout-canvas-nesting, 2026-11-21) - over the whole map when a basin's title is pressed on the
// continent: (a) the basin's lanes, (b) one lane's pipelines with their state controls, (c) one pipeline's timeline.
// Its bar is the path back (crumbs, Esc one level out), the look switcher, the verdicts not yet committed, and a lane's
// pause. The body is one of three looks over the same model (./model.ts); the switcher is the prototype's and goes when
// the owner picks one.

import type { ComponentType } from "react";

import { commit, pause, uncommitted } from "../acts.ts";
import { FAMILIES } from "../pipelines.ts";
import type { DrillLook } from "../store.ts";
import { Gl, Seg } from "../ui/kit.tsx";
import { useCanvas } from "../useCanvas.ts";
import { drillOf, focusLane, openPipe, setLook } from "./acts.ts";
import { basinOf, itemOf, lanesOf, pipesOf, riverOf } from "./model.ts";
import type { LookProps } from "./looks/props.ts";
import { LanesLook } from "./looks/Lanes.tsx";
import { LedgerLook } from "./looks/Ledger.tsx";
import { ShelvesLook } from "./looks/Shelves.tsx";
import { SegKey } from "./Segs.tsx";
import d from "./drill.module.css";

const LOOKS: Readonly<Record<DrillLook, { readonly name: string; readonly title: string; readonly C: ComponentType<LookProps> }>> = {
  lanes: { name: "Lanes", title: "lanes × stations, a block per segment", C: LanesLook },
  shelves: { name: "Shelves", title: "a card per lane, a card per pipeline", C: ShelvesLook },
  ledger: { name: "Ledger", title: "one outline, the timeline beside it", C: LedgerLook },
};

export function Drill() {
  const st = useCanvas();
  const dr = drillOf(st);
  if (dr === null) return null;
  const basin = basinOf(st.scene, dr.basin);
  if (basin === null) return null;
  const lane = riverOf(st.scene, dr.lane);
  const item = itemOf(st.scene, dr.item);
  const props: LookProps = { basin, lanes: lanesOf(basin), lane, pipes: lane === null ? null : pipesOf(lane), item };
  const open = uncommitted(st);
  const Look = LOOKS[st.ui.drillLook].C;
  return (
    <section className={d.drill} data-role="drill" aria-label={`${FAMILIES[dr.basin].name} drill`}>
      <header className={d.bar}>
        <nav className={d.crumbs} aria-label="drill path">
          <button type="button" onClick={() => st.closeSurface()}>Continent</button>
          <span aria-hidden="true">›</span>
          <button type="button" aria-current={lane === null ? "page" : undefined} onClick={() => focusLane(st, null)}>
            {basin.name}
          </button>
          {lane !== null && (
            <>
              <span aria-hidden="true">›</span>
              <button type="button" aria-current={item === null ? "page" : undefined} onClick={() => openPipe(st, null)}>
                {lane.name}
              </button>
            </>
          )}
          {item !== null && (
            <>
              <span aria-hidden="true">›</span>
              <span aria-current="page">{item.short ?? item.label}</span>
            </>
          )}
        </nav>
        <span className={d.grow} />
        <SegKey />
        {lane !== null && !lane.synthetic && lane.group !== null && (
          <button type="button" className={d.btn} onClick={() => void pause(st, lane)}>
            <Gl name={lane.paused ? "play" : "pause"} /> {lane.paused ? "resume" : "pause"}
          </button>
        )}
        {open.length > 0 && (
          <button type="button" className={`${d.btn} ${d.keep}`} onClick={() => void commit(st)}>
            <Gl name="check" /> commit {open.length}
          </button>
        )}
        <Seg label="look" value={st.ui.drillLook} options={(Object.keys(LOOKS) as DrillLook[]).map((k) => ({ key: k, name: LOOKS[k].name, title: LOOKS[k].title }))} onPick={(v) => setLook(st, v)} />
        <button type="button" className={d.close} aria-label="close drill" aria-keyshortcuts="Escape" onClick={() => st.closeSurface()}>
          <Gl name="x" />
        </button>
      </header>
      <div className={d.body}>
        <Look {...props} />
      </div>
    </section>
  );
}
