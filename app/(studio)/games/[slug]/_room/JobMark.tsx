// A JOB AS ONE LINE (spark games S2 WP6a): its state, `dry` when it runs stand-ins, its id, and its error verbatim.
// Nothing when there is no job. The reel steps' JobLine (../../../reels/[slug]/_steps/JobLine.tsx), in the room's skin.
import type { JobState } from "@gt/domain/job";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { StatusPill } from "@gt/ui/components/status/StatusPill.tsx";

import k from "./ask.module.css";

export function JobMark({ job }: { readonly job: { readonly jobId: string; readonly state: JobState; readonly dry?: boolean; readonly error?: string } | undefined }) {
  if (job === undefined) return null;
  return (
    <>
      <span className={k.job}>
        <StatusPill machine="job" state={job.state} />
        {job.dry === true && <Chip label="dry" casing="lower" />}
        <span className={k.jobId}>{job.jobId}</span>
      </span>
      {job.error !== undefined && <ErrorLine message={job.error} />}
    </>
  );
}
