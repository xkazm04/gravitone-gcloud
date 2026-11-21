"use client";

// A PIPELINE'S STATE CONTROLS on its timeline - what can be done to it from here, by where its verdicts live: a scout
// node that waits takes keep or reject (the Board's packet, through ../acts.ts verdict, undone with U); a device reel's
// stops are decided at /reels; a production opens its timeline street. Nothing else is offered, so nothing is refused.

import Link from "next/link";

import { verdict } from "../acts.ts";
import { STATE } from "../tables.ts";
import { Gl, StateChip } from "../ui/kit.tsx";
import { useCanvasStore } from "../useCanvas.ts";
import { openProd } from "./acts.ts";
import type { Pipe } from "./model.ts";
import d from "./lanes.module.css";

export function Controls({ pipe }: { readonly pipe: Pipe }) {
  const st = useCanvasStore();
  const it = pipe.item;
  if (pipe.production !== null) {
    return (
      <span className={d.ctl}>
        <button type="button" className={d.btn} onClick={() => pipe.production !== null && openProd(st, pipe.production)}>
          <Gl name="play" /> Timeline
        </button>
      </span>
    );
  }
  if (it === null) return null;
  const waits = STATE[it.state].waits && it.node !== null;
  return (
    <span className={d.ctl}>
      <StateChip state={it.state} />
      {waits && (
        <>
          <button type="button" className={`${d.btn} ${d.keep}`} aria-label={`keep ${it.label}`} onClick={() => verdict(st, it, "keep")}>
            keep
          </button>
          <button type="button" className={`${d.btn} ${d.reject}`} aria-label={`reject ${it.label}`} onClick={() => verdict(st, it, "reject")}>
            reject
          </button>
        </>
      )}
      {it.reel !== undefined && (
        <Link className={d.btn} href={`/reels/${it.reel.slug}`} prefetch={false}>
          /reels
        </Link>
      )}
    </span>
  );
}
