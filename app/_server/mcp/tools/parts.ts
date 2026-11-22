import { z } from "zod";

import { ok, type Result } from "@gt/domain/errors";
import type { PartOpResult } from "@gt/domain/partView";

import { address, partOpSchema } from "../../../(studio)/projects/[id]/_part/schema.ts";
import { defineOp, READS, WRITES, wrap, type McpToolSpec, type Obj } from "../op.ts";

// gt_edit - a part's view and its op log, as the editors write it (tiger S2). The door is the part
// Server Actions' own (../../../(studio)/projects/[id]/_part/schema.ts), and the verbs are the part
// port's: an op lands on the part's log at a rev under the token's name, a stale rev answers the
// part as it is now (nothing written), and it is on the trail the operator reads - whose ⌫ reaches
// an agent's op like any other. An agent's undo reverts only its own op (the kernel's planUndo and
// the fixture's undoIn refuse a person's, by name). Nothing here launches or spends: an op is never
// an act, and a part's acts stay part_receipt / part_act.

const rev = z.number().int().positive();
const viewOf = (i: { readonly projectId: string; readonly key: string }): string => `/projects/${i.projectId}/${i.key}`;

/** An op's or an undo's answer: applied with the part after it, or a conflict with the part now. */
function answer(r: Result<PartOpResult>, view: string): Result<Obj> {
  if (!r.ok) return r;
  const part = r.value.kind === "applied" ? r.value.view : r.value.current;
  return ok({ kind: r.value.kind, rev: part.rev, part, view });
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
];
