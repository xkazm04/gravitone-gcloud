// THE JOB ENDINGS: one list of the events that end a job, read by every reader that asks
// "is it over, and when". A closed vocabulary (realtime-events): a reader that keeps its own
// copy drifts - a money-stopped job ends with `job.stopped` while its STATE becomes `failed`,
// and the Runs read, the scout's lane clock and the Python settler each once knew a different
// subset, so a stopped job got no end time and no settle.
//
// The event and the state are two facts. `job.stopped` is written beside state `failed`
// (job-run.ts finish); the state machine has no `stopped`, the ledger does.

export const JOB_ENDING_EVENTS = ["job.done", "job.failed", "job.stopped", "job.interrupted", "job.cancelled"] as const;
export type JobEndingEvent = (typeof JOB_ENDING_EVENTS)[number];

export const JOB_ENDING_SET: ReadonlySet<string> = new Set(JOB_ENDING_EVENTS);

/**
 * The endings a producer is TOLD about (job-settle.ts, job_settle.py): all but a cancel, which
 * is an operator's act on a job whose work the producer never finished and has nothing to copy.
 * Derived, so a new ending is a decision here and not a silent omission there.
 */
export const SETTLED_ENDING_EVENTS: readonly JobEndingEvent[] = JOB_ENDING_EVENTS.filter((e) => e !== "job.cancelled");

/** Whether an event type ends a job. */
export const endsJob = (type: string): boolean => JOB_ENDING_SET.has(type);
