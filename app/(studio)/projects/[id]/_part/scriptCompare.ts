import "server-only";

import { compareVersions } from "@/lib/script/compare";
import { ATTRIBUTION_OF } from "@/lib/script/impact";
import { receiptOf, type Version } from "@/lib/script/versions";
import type { RevisionCompare } from "@gt/domain/partView";

import type { ScriptRec } from "./fixtureScript.ts";

// The staged revision against the accepted one, as the script view draws it (lib/script/compare):
// the adopted candidate, else the first. A model version brings its rows, the seams its edit
// broke, the notes the model would not apply and the turn's receipt (an unreported cost reads
// unknown, versions.ts receiptOf); a simulated one brings only the weights it moved. A READ:
// nothing here writes, so opening the comparison leaves the part's rev where it was.

export function revisionCompare(s: ScriptRec, accepted: Version, staged: Version): RevisionCompare | null {
  const c = s.candidates.find((x) => x.id === s.adopted) ?? s.candidates[0];
  if (c === undefined) return null;
  const cmp = compareVersions(c, accepted, staged, ATTRIBUTION_OF);
  if (cmp.engine === "simulated") return { engine: "simulated", renderId: cmp.renderId, weights: cmp.weights };
  return {
    engine: "model",
    renderId: cmp.renderId,
    rows: cmp.rows,
    chainBreaks: (staged.chainBreaks ?? []).filter((b) => b.renderId === c.id).map((b) => ({ at: b.at, why: b.why })),
    modelRefusals: staged.modelRefusals ?? [],
    receipt: receiptOf(staged),
  };
}
