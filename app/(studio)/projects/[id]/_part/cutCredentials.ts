import "server-only";

import type { PartView } from "@gt/domain/partView";
import type { CredentialInputs } from "@/lib/parts/credentialsRead";

import { credentialsOf } from "./fixtureCut.ts";
import type { KCtx } from "./kinds.ts";

// A CUT VIEW CARRIES ITS CREDENTIALS (tiger L1): attached by each side after the view is built,
// because they read every part's log and the kind module sees one project's records only. Kept
// out of the kind's `data` on purpose: the trail's differ reads `data` over past record states,
// and a credentials document there would draw every log line as a change to the cut.

export function withCredentials(v: PartView, ctx: KCtx, inputs: () => CredentialInputs): PartView {
  if (v.kind !== "cut" || v.data.face !== "timeline") return v;
  const c = credentialsOf(ctx, inputs());
  return c === null ? v : { ...v, data: { ...v.data, credentials: c } };
}
