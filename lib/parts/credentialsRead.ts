import { committedResult } from "@gt/kernel/decision/commit";
import { partHistory } from "@gt/kernel/parts/driver";
import type { Reader } from "@gt/kernel/store";

import type { CredentialJobs, CredentialLog, CredentialPacket } from "@/lib/cut/credentials";

// WHAT A CUT'S CREDENTIALS READ FROM THE KERNEL (tiger L1): every planned part's whole log (the
// trail's own reader, `partHistory`, unbounded), the jobs those landings name, and each gate packet
// a log names with its commit's keeps and rejects. One reader serves the cut producer (inside its
// job's transaction) and the real part side's view, so an export and the lane under the monitor
// read one set of facts.

export type CredentialInputs = { readonly logs: readonly CredentialLog[]; readonly jobs: CredentialJobs; readonly packets: readonly CredentialPacket[] };

const GATE = /^gate (.+)$/;

export function credentialInputsIn(r: Reader, projectId: string, parts: readonly { readonly id: string; readonly kind: string }[]): CredentialInputs {
  const logs: CredentialLog[] = [];
  const jobs: Record<string, NonNullable<CredentialLog["lines"][number]["job"]>> = {};
  const ids = new Set<string>();
  for (const p of parts) {
    if (p.kind === "gate" || p.kind === "slot") continue;
    const lines = partHistory(r, { projectId, partId: p.id }, Number.MAX_SAFE_INTEGER);
    if (lines.length === 0) continue;
    logs.push({ part: p.kind, lines });
    for (const l of lines) {
      if (l.job !== undefined) jobs[l.by] = l.job;
      const g = l.gate ? GATE.exec(l.label)?.[1] : undefined;
      if (g !== undefined) ids.add(g);
    }
  }
  const packets = [...ids].sort().map((id): CredentialPacket => {
    const c = committedResult(r, id);
    return c === undefined || !c.ok ? { id, kept: null, rejected: null } : { id, kept: [...c.value.kept].sort(), rejected: [...c.value.rejected].sort() };
  });
  return { logs, jobs, packets };
}
