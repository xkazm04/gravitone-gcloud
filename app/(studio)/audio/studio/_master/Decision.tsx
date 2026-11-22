"use client";

// THE MASTER STAGE'S DECISION ROW (spark audio-compose-unify S2): what the person can do now, by the view's state -
//   none / failed   Master this (Master again), the job queued; the refusal verbatim
//   running         the job: its state, its run id, the time since it started (the desk re-reads it until it ends)
//   done            Keep master / Keep original; keeping the master of a release's track swaps the track to it
//   kept            Release this with the kept take, or back to the release it was opened from
// and SKIP before the keep, always: the original carried on unmastered (Release this with the source; from a release,
// back to it) - no job, nothing archived. The fixture side has no acts: every act is drawn and disabled, as WP6a's was,
// except Release this, whose fixture side opens the scripted release (../_package/ReleaseThis.tsx).
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { StatusPill } from "@gt/ui/components/status/StatusPill.tsx";

import { ReleaseThis } from "../_package/ReleaseThis.tsx";
import type { MasterActs, MasterAnswer, MasterView } from "./view.ts";
import { keptId, sinceWords } from "./words.ts";
import s from "./stage.module.css";

export type DeskActs = MasterActs & {
  readonly swap: (q: { readonly release: string; readonly from: string; readonly to: string }) => Promise<MasterAnswer<unknown>>;
};

/** Time since the job started, once a second; the server's render draws nothing (no clock to disagree with). */
function Elapsed({ startedAt }: { readonly startedAt: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return <span className={s.elapsed}>{now === null ? "" : sinceWords(startedAt, now)}</span>;
}

function threadHref(view: MasterView, fixture: boolean): string {
  const p = new URLSearchParams({ s: "studio" });
  if (view.session !== null) p.set("session", view.session);
  if (fixture) p.set("source", "fixture");
  return `/audio?${p.toString()}`;
}

export function Decision({ view, acts, wizardHref }: { readonly view: MasterView; readonly acts: DeskActs | null; readonly wizardHref: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"run" | "master" | "original" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { state, source } = view;
  const fixture = acts === null;

  const run = async () => {
    if (acts === null) return;
    setBusy("run");
    setError(null);
    const r = await acts.run({ takeId: source.takeId });
    setBusy(null);
    if (!r.ok) return setError(r.error);
    router.refresh();
  };

  const keep = async (choice: "master" | "original") => {
    if (acts === null || state.kind !== "done") return;
    setBusy(choice);
    setError(null);
    const r = await acts.keep({ sourceId: source.takeId, masterId: state.master.takeId, choice });
    if (r.ok && choice === "master" && view.release !== null) {
      const w = await acts.swap({ release: view.release, from: source.takeId, to: state.master.takeId });
      if (!w.ok) setError(w.error);
    }
    setBusy(null);
    if (!r.ok) return setError(r.error);
    router.refresh();
  };

  const kept = keptId(view);
  const skip = wizardHref !== null ? <Button label="Skip" size="lg" href={wizardHref} /> : <ReleaseThis takeId={source.takeId} size="lg" label="Skip, release the original" />;
  return (
    <div className={s.decide}>
      {state.kind === "failed" && kept === null && (
        <span className={s.failed}>
          <ErrorLine message={state.error} />
          <span className={s.run}>{state.runId}</span>
        </span>
      )}
      {kept !== null ? (
        <span className={s.acts}>
          {view.release === null && <ReleaseThis takeId={kept} size="lg" />}
          {wizardHref !== null ? <Button label="Back to the release" glyphAfter="chevR" size="lg" href={wizardHref} /> : <Button label="Back to the thread" size="lg" href={threadHref(view, fixture)} />}
        </span>
      ) : (
        <span className={s.acts}>
          {(state.kind === "none" || state.kind === "failed") && (
            <Button label={state.kind === "failed" ? "Master again" : "Master this"} tone="cyan" solid size="lg" pending={busy === "run"} disabled={acts === null} onPress={() => void run()} />
          )}
          {state.kind === "running" && (
            <span className={s.job}>
              <StatusPill machine="job" state="running" />
              <span className={s.run}>{state.runId}</span>
              <Elapsed startedAt={state.startedAt} />
            </span>
          )}
          {state.kind === "done" && (
            <>
              <Button label="Keep master" tone="emerald" solid size="lg" pending={busy === "master"} disabled={acts === null || busy !== null} onPress={() => void keep("master")} />
              <Button label="Keep original" size="lg" pending={busy === "original"} disabled={acts === null || busy !== null} onPress={() => void keep("original")} />
            </>
          )}
          {skip}
        </span>
      )}
      {error !== null && <ErrorLine message={error} live />}
    </div>
  );
}
