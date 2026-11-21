"use client";

// LOOK B · SHELVES - the contact sheet. The basin is a shelf of lane cards: the lane's pictures first, its road of
// achieved blocks under them, its tally. A lane focused is a shelf of pipeline cards: poster, title, the record's own
// words, its road, its controls. A pipeline opens its timeline in a drawer from the right, the shelf still beside it.

import { cx } from "../../ui/kit.tsx";
import { useCanvasStore } from "../../useCanvas.ts";
import { focusLane, openPipe } from "../acts.ts";
import { Controls } from "../Controls.tsx";
import { Detail } from "../Detail.tsx";
import { Segs } from "../Segs.tsx";
import type { Lane, Pipe } from "../model.ts";
import s from "./shelves.module.css";
import type { LookProps } from "./props.ts";

function Pics({ srcs }: { readonly srcs: readonly string[] }) {
  if (srcs.length === 0) return <div className={s.noPic} aria-hidden="true" />;
  return (
    <div className={cx(s.pics, srcs.length > 1 && s.quad)}>
      {srcs.map((src) => (
        // eslint-disable-next-line @next/next/no-img-element -- a lot's first frame by the scout or reel file door
        <img key={src} src={src} alt="" loading="lazy" />
      ))}
    </div>
  );
}

function LaneCard({ ln }: { readonly ln: Lane }) {
  const st = useCanvasStore();
  return (
    <button type="button" className={s.card} onClick={() => focusLane(st, ln.river.key)}>
      <Pics srcs={ln.posters} />
      <span className={s.title}>{ln.name}</span>
      <span className={s.meta}>{`${ln.group} · ${ln.n} pieces`}</span>
      <Segs segs={ln.segs} size="md" />
      <span className={s.tally}>
        <b className={s.emerald}>{ln.kept}</b> kept
        {ln.waiting > 0 && (
          <>
            {" · "}
            <b className={s.amber}>{ln.waiting}</b> waiting
          </>
        )}
        {ln.making > 0 && (
          <>
            {" · "}
            <b className={s.cyan}>{ln.making}</b> making
          </>
        )}
        {ln.failed > 0 && (
          <>
            {" · "}
            <b className={s.rose}>{ln.failed}</b> failed
          </>
        )}
        {ln.river.paused && " · paused"}
      </span>
    </button>
  );
}

function PipeCard({ p, on }: { readonly p: Pipe; readonly on: boolean }) {
  const st = useCanvasStore();
  return (
    <article className={cx(s.card, s.pipe, on && s.on)}>
      <button type="button" className={s.open} aria-label={`open ${p.label}`} onClick={() => openPipe(st, p.item?.id ?? null, p.production)}>
        <Pics srcs={p.poster === null ? [] : [p.poster]} />
        <span className={s.title}>{p.label}</span>
        <span className={s.meta}>{p.sub}</span>
      </button>
      <Segs segs={p.segs} size="md" />
      <Controls pipe={p} />
    </article>
  );
}

export function ShelvesLook({ lanes, lane, pipes, item }: LookProps) {
  return (
    <div className={cx(s.wrap, item !== null && s.withDrawer)}>
      <div className={s.shelf}>
        {lane === null ? lanes.map((ln) => <LaneCard key={ln.river.key} ln={ln} />) : (pipes ?? []).map((p) => <PipeCard key={p.id} p={p} on={p.item !== null && p.item === item} />)}
      </div>
      {item !== null && (
        <aside className={s.drawer}>
          <Detail it={item} />
        </aside>
      )}
    </div>
  );
}
