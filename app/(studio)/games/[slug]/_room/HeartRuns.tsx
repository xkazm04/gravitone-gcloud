"use client";

// THE RUNS AND THE TRIALS ON THE HEART DESK (spark dating-sim WP-E). A live run (lib/games/runs.ts) is a row, newest first:
// when, its live scenes, the highest beat a scene led onto, the ending, the pictures it reused and drew (lib/games/
// runSummary.ts). Keeping one writes its scenes into the game as written screens - the confirm states how many - and marks
// it kept (../_actions/runs.ts). A trial (lib/games/reports.ts) is a persona's headless run: the beats it reached, how she
// felt scene by scene, her verdict and her reason in her own words.
import { useCallback, useEffect, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import type { LiveRun } from "@gt/domain/gameWorld";

import type { TrialReport } from "../../../../../lib/games/reports.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { runSummary, type RunSummary } from "../../../../../lib/games/runSummary.ts";
import { SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import h from "./heart.module.css";

const when = (at: string): string => at.slice(0, 16).replace("T", " ");
const secs = (ms: number): string => `${Math.round(ms / 1000)} s`;

type Load<T> = { readonly rows?: readonly T[]; readonly error?: string };

/** One read on open, again after a keep. */
function useRead<T>(read: ((i: { readonly slug: string }) => Promise<ActionResult<readonly T[]>>) | undefined, slug: string): readonly [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({});
  const [n, setN] = useState(0);
  useEffect(() => {
    if (read === undefined) return;
    let live = true;
    void read({ slug })
      .then((r) => live && setLoad(r.ok ? { rows: r.value } : { error: r.error.error }))
      .catch((e: unknown) => live && setLoad({ error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [read, slug, n]);
  return [load, useCallback(() => setN((x) => x + 1), [])];
}

export function HeartRuns() {
  const { m, acts, refresh, locked } = useRoom();
  const g = m.view.game;
  const [runs, again] = useRead<LiveRun>(acts.heart?.runs, g.slug);
  const [asking, setAsking] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const keep = async (id: string): Promise<void> => {
    const act = acts.heart?.keepRun;
    if (act === undefined || busy) return;
    setBusy(true);
    setError(undefined);
    const r = await act({ slug: g.slug, runId: id }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    setAsking(undefined);
    again();
    refresh();
  };
  const rows: readonly RunSummary[] = (runs.rows ?? []).map((r) => runSummary(g, r));
  return (
    <>
      <SectionLabel variant="panel" text="Runs" count={runs.rows === undefined ? undefined : rows.length} />
      {runs.error !== undefined && <ErrorLine message={runs.error} live />}
      {error !== undefined && <ErrorLine message={error} live />}
      <ul className={h.list} data-role="runs">
        {rows.map((r) => (
          <li key={r.id} className={h.item} data-kept={r.kept === undefined ? undefined : ""} data-role="run">
            <span className={h.mono}>{when(r.at)}</span>
            <Tally value={r.screens} label="scenes" />
            {r.beat !== undefined && <Chip label="beat" value={r.beat} tone="cyan" casing="lower" />}
            {r.ending !== undefined && <Chip label={r.ending} tone="rose" casing="lower" />}
            <Chip label="pictures" value={`${r.hits} reused · ${r.draws} drawn`} casing="lower" ghost />
            {r.kept !== undefined ? (
              <Chip label="kept" value={when(r.kept)} tone="emerald" casing="lower" />
            ) : (
              <Button label="keep" size="sm" disabled={acts.heart === undefined || locked !== undefined} onPress={() => setAsking(r.id)} />
            )}
            {asking === r.id && (
              <span className={h.confirm} role="group" aria-label={`keep ${r.id}`}>
                adds {r.screens} written screen{r.screens === 1 ? "" : "s"} to {g.title}
                <Button label="keep run" size="sm" tone="amber" solid pending={busy} onPress={() => void keep(r.id)} />
                <Button label="cancel" size="sm" disabled={busy} onPress={() => setAsking(undefined)} />
              </span>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function HeartTrials() {
  const { m, acts } = useRoom();
  const [trials] = useRead<TrialReport>(acts.heart?.trials, m.view.game.slug);
  const rows = trials.rows ?? [];
  return (
    <>
      <SectionLabel variant="panel" text="Trials" count={trials.rows === undefined ? undefined : rows.length} />
      {trials.error !== undefined && <ErrorLine message={trials.error} live />}
      <ul className={h.list} data-role="trials">
        {rows.map((t) => (
          <li key={`${t.at}-${t.persona}`} className={h.item} data-role="trial">
            <Chip label={t.persona} tone="cyan" casing="lower" />
            <span className={h.mono}>{when(t.at)}</span>
            {t.dry === true && <Chip label="dry" casing="lower" ghost />}
            <Tally value={t.scenes.length} label="scenes" />
            {t.beats.length > 0 && <Chip label="beats" value={t.beats.join(" ")} casing="lower" />}
            {t.verdict !== undefined ? <Chip label={t.verdict.yes ? "yes" : "no"} tone={t.verdict.yes ? "emerald" : "rose"} /> : <Chip label={t.stopped} tone="amber" casing="lower" />}
            <span className={h.mono}>{secs(t.wallMs)}</span>
            <span className={h.mono}>{t.scenes.map((s) => s.feeling).join(" → ")}</span>
            {t.verdict !== undefined && <p className={h.say}>{t.verdict.reason}</p>}
            {t.stuck !== undefined && <p className={h.say}>{t.stuck}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}
