// THE READ PATH: readStep, the honest read that tells a never-written key from a
// failed read.
//
// Split out of v1's stepStore.ts; the door is now index.ts, which re-exports it. v1's flattened
// `loadStep` is gone: it returned the seeded default for a failed read as well as for a key never
// written, so a caller that wrote after it could overwrite a stored record it had failed to read.

import { STEPS_STORE } from "@/lib/studioDb";

import { inIssueOrder } from "./saveOrder";
import { seededFor } from "./seededDefault";
import type { ResearchStepData } from "./stepDataResearch";
import type { ReadOutcome } from "./storageOutcome";
import { key, withStore } from "./withStore";

/** The honest read: tells a never-written key from a failed read. */
export async function readStep<T = ResearchStepData>(
  projectId: string,
  phase: string,
): Promise<ReadOutcome<T>> {
  // In issue order with the writes to this key (saveOrder.ts): a read issued after a save in the
  // same tick opened its transaction first and returned what the save was about to replace.
  const r = await inIssueOrder(key(projectId, phase), () =>
    withStore("read", projectId, phase, (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(STEPS_STORE, "readonly");
        const req = tx.objectStore(STEPS_STORE).get(key(projectId, phase));
        req.onsuccess = () => resolve(req.result?.data);
        req.onerror = () => reject(req.error ?? new Error("read failed"));
      }),
    ),
  );
  if (!r.ok) return r;
  return { ok: true, data: (r.value ?? seededFor(projectId, phase)) as T | undefined };
}
