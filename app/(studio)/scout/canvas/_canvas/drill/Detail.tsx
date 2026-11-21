"use client";

// THE PIPELINE'S TIMELINE - level c, where the street was. A production's timeline is its own street (the Timeline the
// pulled commit made; ./acts.ts openPipe goes there). Here, the two other kinds of work:
//   - a device reel: its film's twelve frames laid on the film's own clock, its road's stations named and coloured;
//   - a scout node: its lineage on the stage clock, seed to output, every ancestor and descendant a press away.

import Link from "next/link";

import { FAMILIES } from "../pipelines.ts";
import type { Item } from "../scene/types.ts";
import { STAGES, STAGE_NAME, STATE } from "../tables.ts";
import { cx, StateChip } from "../ui/kit.tsx";
import { useCanvas } from "../useCanvas.ts";
import { markOf, segments } from "./achieved.ts";
import { openPipe } from "./acts.ts";
import { Controls } from "./Controls.tsx";
import { lineageOf, posterOf, type Pipe } from "./model.ts";
import { Segs } from "./Segs.tsx";
import d from "./drill.module.css";

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function ReelClock({ it }: { readonly it: Item }) {
  const r = it.reel;
  if (r === undefined) return null;
  const secs = r.seconds?.desktop ?? r.seconds?.phone;
  return (
    <div className={d.clock}>
      {r.strip.length === 0 ? (
        <div className={d.noFilm}>{r.stage}</div>
      ) : (
        <ol className={d.frames} aria-label={`${r.title}: ${r.strip.length} frames`}>
          {r.strip.map((src, i) => (
            <li key={src}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a film frame by the reel file door */}
              <img src={src} alt="" loading="lazy" />
              {secs !== undefined && <small>{mmss((secs * i) / Math.max(1, r.strip.length - 1))}</small>}
            </li>
          ))}
        </ol>
      )}
      <Link className={d.btn} href={`/reels/${r.slug}`} prefetch={false}>
        open at /reels
      </Link>
    </div>
  );
}

function Lineage({ it }: { readonly it: Item }) {
  const st = useCanvas();
  const line = lineageOf(st.scene, it);
  return (
    <div className={d.lineage} role="list" aria-label={`${it.label}: lineage`}>
      {STAGES.map((stage, si) => {
        const here = line.filter((x) => x.si === si);
        return (
          <div key={stage} className={d.stageCol} role="listitem">
            <h4>{STAGE_NAME[stage]}</h4>
            {here.map((x) => {
              const poster = posterOf(x);
              return (
                <button key={x.id} type="button" className={cx(d.node, x === it && d.on, d[STATE[x.state].tone])} aria-current={x === it ? "true" : undefined} onClick={() => openPipe(st, x.id)}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a node's first frame by the scout file door */}
                  {poster !== null && <img src={poster} alt="" loading="lazy" />}
                  <span>{x.short ?? x.label}</span>
                  <StateChip state={x.state} />
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function Detail({ it }: { readonly it: Item }) {
  const fam = it.river.basin;
  const pipe: Pipe = { id: it.id, label: it.label, sub: "", segs: segments(fam, [markOf(it)]), item: it, poster: posterOf(it), at: it.at, production: null };
  return (
    <section className={d.detail} aria-label={`${it.label}: timeline`}>
      <header className={d.detailHead}>
        <h3>{it.label}</h3>
        <span className={d.meta}>{[FAMILIES[fam].name, it.river.name, it.at].join(" · ")}</span>
        <Controls pipe={pipe} />
      </header>
      {it.reel !== undefined && <p className={d.hook}>{it.reel.hook}</p>}
      <Segs segs={pipe.segs} size="lg" names />
      {it.reel !== undefined ? <ReelClock it={it} /> : <Lineage it={it} />}
    </section>
  );
}
