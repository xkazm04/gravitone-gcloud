import "server-only";

import type { Event } from "@gt/domain/event";
import { ok } from "@gt/domain/errors";
import type { Job } from "@gt/domain/job";
import { queryEvents } from "@gt/kernel/events-query";
import { list } from "@gt/kernel/job";

import { FIXTURE_MODE } from "../../../../../lib/fixtures/mode.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import { freshLedger, liveNow } from "../../../../../lib/ledger/v1/sync.ts";
import { startableCycles, type StartableCycle } from "../../../../../lib/producers/dojo.ts";
import type { ProjectList } from "@gt/domain/produce";

import type { ComposeChoices, LaneHoldView, ProduceJob } from "../../_port/contract.ts";
import { SIDE, serverProduce } from "../../_port/port.ts";
import type { WorkerRead } from "../../_plan/WorkerChip.tsx";
import { readWorker } from "../../_plan/workerRead.ts";
import { buildRuns, spanAround, type KernelJobInput, type RunsModel } from "./model.ts";

// RUNS' ONE READ, at render time and server-side only (Server Component data, plan §9.2).
//
// What it reads, each bounded:
//   v1 live work   liveNow() walks every registered source (lib/ledger/v1/sources.ts); each
//                  adapter bounds its own fan-out (its READ_CAP, facts.ts readEach width 8);
//   kernel jobs    @gt/kernel/job list(): the last KERNEL_CAP in queue order (ord, n), and a
//                  problem naming how many were left out (list() itself has no limit yet);
//   ledger past    one time-ordered page of run.start/run.end/commit in the window (at most
//                  LEDGER_CAP), plus the starts of runs that ended inside it but began before
//                  it, by subject id, at most 200 ids a query;
//   worker         the kernel's queue and leases (../../_plan/workerRead.ts): queued work and
//                  nothing beating is the totals' worker chip.
// It also asks for a fresh ledger (freshLedger: a non-blocking sync under the store's claim,
// at most every 30 s), so watching Runs is what keeps the ledger's past current - and the
// events that sync appends reach this page through the SSE stream as a refresh.
//
// Phase 4 (L28): the produce port (../../_port/port.ts) adds its jobs (scheduled, with their
// acts), its held lanes, its project list and Compose's choices. While the port answers from its
// fixture side, those are fixture records beside the real v1 reading, and the page says so
// (`produce`).

export const LEDGER_CAP = 1000;
export const KERNEL_CAP = 500;
const IDS_PER_QUERY = 200;

export type RunsData = {
  readonly model: RunsModel;
  /** The ledger's newest seq at render: the SSE stream continues from here. */
  readonly head: number;
  readonly universe: "real" | "fixture";
  /** Which side the produce port answers from. */
  readonly produce: "fixture" | "real";
  readonly holds: readonly LaneHoldView[];
  readonly projects: ProjectList;
  readonly choices: ComposeChoices | null;
  /** Dojo cycles the skill left `planning` with a gen-spec: the start-cycle door's list (L45). */
  readonly cycles: readonly StartableCycle[];
  /** The ledger or the kernel could not be read; the live half still renders. */
  readonly problems: readonly { readonly source: string; readonly error: string }[];
  /** Whether a worker beats while jobs are queued (../../_plan/workerRead.ts): the totals' worker chip. */
  readonly worker: WorkerRead;
};

function kernelInput(j: Job): KernelJobInput {
  return {
    id: j.id,
    title: `${j.of.kind} ${j.of.id}`,
    lane: j.lane,
    state: j.state,
    ...(j.lease === undefined ? {} : { startedAt: j.lease.acquiredAt }),
    progress: j.progress,
    attempt: j.attempt,
    ...(j.error === undefined ? {} : { error: j.error.message }),
  };
}

export async function loadRuns(now: number = Date.now()): Promise<RunsData> {
  const problems: { source: string; error: string }[] = [];
  const sync = freshLedger();
  if (!sync.ok) problems.push({ source: "ledger-sync", error: sync.error.message });

  const live = await liveNow();
  const span = spanAround(now);
  const ledger: Event[] = [];
  const jobs: KernelJobInput[] = [];
  let head = 0;

  const port = serverProduce();
  const pj = port.listJobs();

  const k = kernel();
  if (!k.ok) problems.push({ source: "kernel", error: k.error.message });
  else {
    const store = k.value.store;
    const page = queryEvents(store, { type: ["run.start", "run.end", "commit"], since: new Date(span.from).toISOString(), by: "time", order: "desc", limit: LEDGER_CAP });
    if (!page.ok) problems.push({ source: "ledger", error: page.error.message });
    else {
      head = page.value.head;
      ledger.push(...page.value.events);
      if (page.value.capped) problems.push({ source: "ledger", error: `more than ${LEDGER_CAP} run events in the window; the oldest are not drawn` });
      const started = new Set(page.value.events.filter((e) => e.type === "run.start").map((e) => e.subject.id));
      const orphans = [...new Set(page.value.events.filter((e) => e.type === "run.end" && !started.has(e.subject.id)).map((e) => e.subject.id))];
      for (let i = 0; i < orphans.length; i += IDS_PER_QUERY) {
        const more = queryEvents(store, { type: ["run.start"], subject: { ids: orphans.slice(i, i + IDS_PER_QUERY) }, limit: LEDGER_CAP });
        if (!more.ok) problems.push({ source: "ledger", error: more.error.message });
        else ledger.push(...more.value.events);
      }
    }
    // On the real side the produce read is the same jobs table, and buildRuns drops every kernel row
    // it owns: when it answered for every job (as many as the table holds), the kernel read would
    // be thrown away whole, so it is not made. Short of that (a table past JOBS_CAP, or a row the
    // produce read did not place) the kernel read stands: the newest KERNEL_CAP rows, with the
    // table's COUNT telling how many were left out.
    const total = store.read((r) => r.get("SELECT count(*) AS n FROM jobs"));
    const held = total.ok && total.value !== undefined ? Number(total.value["n"]) : undefined;
    const answered = pj.ok ? pj.value.length : -1;
    const covered = SIDE === "real" && held !== undefined && held === answered && answered <= KERNEL_CAP;
    const kj = covered ? ok<Job[]>([]) : list(store, { limit: KERNEL_CAP });
    if (!kj.ok) problems.push({ source: "kernel jobs", error: kj.error.message });
    else {
      const over = (held ?? kj.value.length) - kj.value.length;
      if (over > 0) problems.push({ source: "kernel jobs", error: `more than ${KERNEL_CAP} kernel jobs; the first ${over} in queue order are not drawn` });
      jobs.push(...kj.value.map(kernelInput));
    }
  }

  const produced: ProduceJob[] = [];
  if (pj.ok) produced.push(...pj.value);
  else problems.push({ source: "produce", error: pj.error.message });
  const holds = port.listHolds();
  if (!holds.ok) problems.push({ source: "produce holds", error: holds.error.message });
  const plist = port.listProjects();
  if (!plist.ok) problems.push({ source: "produce projects", error: plist.error.message });
  const choices = port.composeChoices();
  const cycles = startableCycles();
  if (!cycles.ok) problems.push({ source: "dojo cycles", error: cycles.error.message });

  return {
    model: buildRuns({ now, live, kernel: jobs, ledger, produce: produced }),
    head,
    universe: FIXTURE_MODE ? "fixture" : "real",
    produce: SIDE,
    holds: holds.ok ? holds.value : [],
    projects: plist.ok ? plist.value : { projects: [], truncated: false },
    choices: choices.ok ? choices.value : null,
    cycles: cycles.ok ? cycles.value : [],
    problems,
    worker: readWorker(),
  };
}
