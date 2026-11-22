"use client";

// THE MASTER STAGE'S CLIENT ISLAND (spark audio-compose-unify S2; look C "Strip", the owner's pick 2026-11-22 over
// Console and Meter bridge). The ear's instrument and nothing else: the take's name and what tone-1 aimed at, one wide
// strip of the heard version over the other (@gt/ui ab/ABStrip), one A|B switch with each side's loudness and the keys
// (@gt/ui ab/ABSwitch, keymap `audio.master`), and the decision row under it (./Decision.tsx). The A/B is gapless and
// loudness-matched by construction (@gt/ui ab/useAB.ts plays both from the same second at `view.matched`'s trims).
// A running job is re-read every two seconds (router.refresh) until it is done or failed. The ground takes the
// state's light (RoomLight): at rest neutral, running cyan, failed rose, awaiting the ear amber, kept emerald.
import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";

import { ABStrip } from "@gt/ui/components/ab/ABStrip.tsx";
import { ABSwitch } from "@gt/ui/components/ab/ABSwitch.tsx";
import { useAB } from "@gt/ui/components/ab/useAB.ts";
import { EarButton } from "@gt/ui/components/audio/EarButton.tsx";
import { clockOf } from "@gt/ui/components/audio/mix.ts";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { RoomLight, type RoomKind } from "@gt/ui/components/roomlight/RoomLight.tsx";

import { Decision, type DeskActs } from "./Decision.tsx";
import type { MasterView } from "./view.ts";
import { afterWords, keptSide, loudWords, refWords } from "./words.ts";
import s from "./stage.module.css";

/** How often a running job is re-read. */
const POLL_MS = 2000;

function roomOf(view: MasterView): RoomKind {
  if (view.kept !== undefined) return "ready";
  return ({ none: "neutral", running: "clear", failed: "block", done: "warn" } as const)[view.state.kind];
}

export function MasterDesk({ view, acts, wizardHref }: { readonly view: MasterView; readonly acts: DeskActs | null; readonly wizardHref: string | null }) {
  const router = useRouter();
  const { state, source } = view;

  useEffect(() => {
    if (state.kind !== "running") return;
    const id = window.setInterval(() => router.refresh(), POLL_MS);
    return () => window.clearInterval(id);
  }, [state.kind, router]);

  const masterHref = state.kind === "done" ? state.master.href : null;
  const sourceDb = view.matched?.sourceDb ?? 0;
  const masterDb = view.matched?.masterDb ?? 0;
  // The server's peaks draw the strip (S3): when both sides carry them nothing is fetched before Play.
  const masterPeaks = state.kind === "done" ? state.master.peaks : undefined;
  const before = useMemo(() => ({ href: source.href, gainDb: sourceDb, peaks: source.peaks ?? null }), [source.href, sourceDb, source.peaks]);
  const after = useMemo(() => (masterHref === null ? null : { href: masterHref, gainDb: masterDb, peaks: masterPeaks ?? null }), [masterHref, masterDb, masterPeaks]);
  const ab = useAB({ before, after, name: source.title, durationS: source.durationS });
  const ref = refWords(view.reference);

  return (
    <section className={s.stage} data-stage="master" data-take={source.takeId} data-state={state.kind} aria-label={`master ${source.title}`}>
      <RoomLight kind={roomOf(view)} />
      <header className={s.top}>
        <h1 className={s.title}>{source.title}</h1>
        <span className={s.ref}>
          {`${view.recipe} · `}
          <b>{ref.name}</b> · {ref.basis}
        </span>
      </header>
      <ABStrip ab={ab} name={source.title} />
      <div className={s.row}>
        <EarButton state={ab.loading ? "loading" : ab.playing ? "playing" : "idle"} name={source.title} onPress={ab.toggle} big />
        <span className={s.clock}>{`${clockOf(ab.clock)} / ${clockOf(ab.duration ?? 0)}`}</span>
        <ABSwitch ab={ab} before={{ word: "Before", facts: loudWords(source.loudness) }} after={{ word: "After", facts: afterWords(view) }} kept={keptSide(view)} />
        {state.kind === "done" && <span className={s.matched}>{view.matched === null ? "levels not matched" : "level-matched"}</span>}
        <span className={s.keys}>
          <Keycaps mode="audio.master" label="A/B keys" />
        </span>
      </div>
      {ab.failed !== null && <ErrorLine message={ab.failed} live />}
      <Decision view={view} acts={acts} wizardHref={wizardHref} />
    </section>
  );
}
