import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import type { PartOpResult, PartView } from "@gt/domain/partView";

import { address, partOpSchema } from "../../../(studio)/projects/[id]/_part/schema.ts";
import { defineOp, READS, WRITES, wrap, type McpToolSpec, type Obj } from "../op.ts";

// gt_edit - a part's view and its op log, as the editors write it (tiger S2). The door is the part
// Server Actions' own (../../../(studio)/projects/[id]/_part/schema.ts), and the verbs are the part
// port's: an op lands on the part's log at a rev under the token's name, a stale rev answers the
// part as it is now (nothing written), and it is on the trail the operator reads - whose ⌫ reaches
// an agent's op like any other. An agent's undo reverts only its own op (the kernel's planUndo and
// the fixture's undoIn refuse a person's, by name). Nothing here launches or spends: an op is never
// an act, and a part's acts stay part_receipt / part_act.
// `credentials` reads a cut's credentials (tiger L1, lib/cut/credentials.ts) as the lane under the
// Cut monitor draws them - the same view, so an agent and the operator read one document.

const rev = z.number().int().positive();
const viewOf = (i: { readonly projectId: string; readonly key: string }): string => `/projects/${i.projectId}/${i.key}`;

/** An op's or an undo's answer: applied with the part after it, or a conflict with the part now. */
function answer(r: Result<PartOpResult>, view: string): Result<Obj> {
  if (!r.ok) return r;
  const part = r.value.kind === "applied" ? r.value.view : r.value.current;
  return ok({ kind: r.value.kind, rev: part.rev, part, view });
}

/** A cut's credentials as an agent or the publish step reads them (tiger L1): the cut as it stands
 *  now, and the digest each export shipped with. An ad's finish has no EDL, so no credentials. */
function credentialsOf(r: Result<PartView>, view: string): Result<Obj> {
  if (!r.ok) return r;
  const v = r.value;
  if (v.kind !== "cut") return err("invalid", `${v.key} is a ${v.kind} part, not a cut`);
  if (v.data.face !== "timeline" || v.data.credentials === undefined) return err("invalid", "an ad's finish has no cut document to credit");
  const { digest, credentials } = v.data.credentials;
  return ok({ digest, credentials, exports: v.data.exports.map((e) => ({ id: e.id, label: e.label, mode: e.mode, ...(e.credentials === undefined ? {} : { credentials: e.credentials }) })), view });
}

export const PART_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: "edit",
    op: "part",
    title: "Read a part",
    description: "One part as its editor draws it: rev, verdict, the work's data, acts, the undo trail and the whole op log (who made each write).",
    input: z.object(address).strict(),
    annotations: READS,
    writes: false,
    run: async (i, { deps }) => wrap(await (await deps.part()).loadPart(i), "part", { view: viewOf(i) }),
  }),
  defineOp({
    family: "edit",
    op: "part_op",
    title: "Edit a part",
    description: "One editor op (`edit`, the editor's own op shape) on a part at `baseRev`, logged under this token's name. A stale rev is a conflict answering the part as it is now.",
    // `edit`, not `op`: a family tool's `op` names the door's op (../projection.ts familySchema).
    input: z.object({ ...address, baseRev: rev, edit: partOpSchema }).strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ edit, ...i }, { deps, agent }) => answer(await (await deps.part()).opPart({ ...i, op: edit }, agent.who), viewOf(i)),
  }),
  defineOp({
    family: "edit",
    op: "part_undo",
    title: "Undo this token's op",
    description: "Undo the part's newest op still in effect, at `baseRev`, when this token made it; a person's op is refused by name.",
    input: z.object({ ...address, baseRev: rev }).strict(),
    annotations: WRITES,
    writes: true,
    run: async (i, { deps, agent }) => answer(await (await deps.part()).undoPart(i, agent.who), viewOf(i)),
  }),
  defineOp({
    // In the part family, not gt_read: gt_read's description is at the 240-char cap.
    family: "edit",
    op: "credentials",
    title: "Cut credentials",
    description: "A cut's credentials: per segment what made it, which cards its figures cite and their standing, and the decisions behind it; synthetic, figures sourced and stand-ins; each export's digest.",
    input: z.object(address).strict(),
    annotations: READS,
    writes: false,
    run: async (i, { deps }) => credentialsOf(await (await deps.part()).loadPart(i), viewOf(i)),
  }),
];
