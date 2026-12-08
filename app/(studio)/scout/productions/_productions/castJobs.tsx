// A CASTING JOB AS ONE LINE, for the panel, its roles and its slates: the state, what it makes, its error verbatim.
import type { CastJob } from "@gt/domain/production";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { EntryPill } from "@gt/ui/components/status/StatusPill.tsx";

import s from "./productions.module.css";

type JobState = { readonly state: string };
export const inFlight = (j: JobState | undefined): boolean => j?.state === "queued" || j?.state === "running";
export const failedJob = (j: JobState | undefined): boolean => j?.state === "failed" || j?.state === "interrupted";

function jobWords(j: CastJob): string {
  if (j.state === "queued") return "queued";
  if (j.state === "running") return `${j.step ?? "running"} · ${j.done}/${j.total || "?"}`;
  return j.state;
}

export function JobLine({ label, job }: { readonly label: string; readonly job: CastJob }) {
  return (
    <div className={s.row} data-job-state={job.state}>
      <EntryPill entry={inFlight(job) ? { look: "running", label: jobWords(job) } : failedJob(job) ? { look: "failed", label: job.state } : { look: "done", label: job.state }} />
      <span className={s.meta}>{label}</span>
      {job.error !== undefined && <ErrorLine message={job.error} />}
    </div>
  );
}
