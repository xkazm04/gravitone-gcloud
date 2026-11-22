"use client";

// THE DEVICE'S REELS IN THE SHEET - the reels river and its towns, grouped by /reels' own stage label and hue
// (lib/reel/stageLook.ts) and counted by its tally, never by the canvas's item states: a reel at data and one at
// review are two stages here, as they are at /reels.

import { FILM_STAGES, type FilmStage } from "@/lib/reel/film";
import { STAGE_LOOK } from "@/lib/reel/stageLook";

import { reelTally, reelTone } from "../../scene/reels.ts";
import type { Item, River, Town } from "../../scene/types.ts";
import { useCanvas } from "../../useCanvas.ts";
import { Chip } from "../kit.tsx";
import s from "../sheet.module.css";
import { crumbsFor, Head } from "./Head.tsx";
import { NotesSec, Rows, Sec, stageName, StagePips } from "./shared.tsx";

/** The items by film stage, in the stage machine's order; stages with none are left out. */
function byStage(its: readonly Item[]): [FilmStage, Item[]][] {
  const by = new Map<FilmStage, Item[]>();
  for (const it of its) if (it.reel !== undefined) by.set(it.reel.stage, [...(by.get(it.reel.stage) ?? []), it]);
  return FILM_STAGES.flatMap((st) => {
    const its = by.get(st);
    return its === undefined ? [] : [[st, its] as [FilmStage, Item[]]];
  });
}

function StageSecs({ its }: { readonly its: readonly Item[] }) {
  return (
    <>
      {byStage(its).map(([stage, here]) => (
          <Sec
            key={stage}
            title={
              <>
                <span style={{ color: `var(--${reelTone(stage)})` }} aria-hidden="true">
                  ●
                </span>{" "}
                {STAGE_LOOK[stage].label}
              </>
            }
            n={here.length}
          >
            <Rows its={here} cap={8} />
          </Sec>
      ))}
    </>
  );
}

function StageChips({ its }: { readonly its: readonly Item[] }) {
  return (
    <>
      {byStage(its).map(([stage, here]) => (
        <Chip key={stage} tone={reelTone(stage)}>{`${here.length} ${STAGE_LOOK[stage].label}`}</Chip>
      ))}
    </>
  );
}

export function ReelTownSheet({ t }: { readonly t: Town }) {
  const st = useCanvas();
  const sel = { type: "town", ref: t } as const;
  return (
    <>
      <Head sel={sel} crumbs={crumbsFor(st, sel)} title={`${t.river.name} · ${stageName(t.si)}`} chips={<StageChips its={t.items} />} />
      <div className={s.body}>
        <NotesSec sel={sel} />
        <StageSecs its={t.items} />
      </div>
    </>
  );
}

export function ReelRiverSheet({ rv }: { readonly rv: River }) {
  const st = useCanvas();
  const sel = { type: "river", ref: rv } as const;
  const t = reelTally(rv);
  return (
    <>
      <Head
        sel={sel}
        crumbs={crumbsFor(st, sel)}
        title={rv.name}
        chips={
          <>
            <Chip tone={t.yours > 0 ? "amber" : "muted"}>{`${t.yours} yours`}</Chip>
            <Chip tone="emerald">{`${t.released}/${t.total} released`}</Chip>
          </>
        }
      />
      <div className={s.body}>
        <Sec title="Reach">
          <StagePips r={rv} />
        </Sec>
        <NotesSec sel={sel} />
        <StageSecs its={rv.items} />
      </div>
    </>
  );
}
