"use server";

// REJECT A REEL FROM A SCREEN (the owner's rule of 2026-11-22): the canvas reel sheet's Reject and /reels/<slug>'s
// drop both come here, and here goes to the one act, lib/reel/reject.ts `rejectReel` - the reel kept as a rejected
// path (its idea, table, pages, verdicts and recipe), its media deleted and recorded, its slots cancelled. The press
// is the operator's (a signed-in session; an agent never reaches this door). `dry` is the confirm's count.
//
// The fixture side deletes nothing: its dry answer is the fixture reel's own media as a plan, and a real press is
// refused in a sentence.
import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";

import type { ActionResult } from "../../../_server/actionCore.ts";
import { action } from "../../../_server/action.ts";
import { rejectReel, type RejectReport } from "../../../../lib/reel/reject.ts";
import { isReelSlug } from "../../../../lib/reel/store.ts";
import type { ArchivedFile } from "../../../../lib/reel/types.ts";
import { FIXTURE_REELS } from "../_port/fixtureData.ts";
import { SIDE } from "../_port/port.ts";

const rejectInput = z.strictObject({
  slug: z.string().min(1).max(60).refine(isReelSlug, "not a reel slug"),
  reason: z.string().max(4000).optional(),
  reasons: z.array(z.string().min(1).max(40)).max(11).optional(),
  dry: z.boolean().optional(),
});

export type RejectActInput = { readonly slug: string; readonly reason?: string; readonly reasons?: readonly string[]; readonly dry?: boolean };

/** The fixture reel's media as the reject would plan it. */
function fixturePlan(slug: string): Result<RejectReport> {
  const d = FIXTURE_REELS.find((r) => r.slug === slug);
  if (d === undefined) return err("not-found", `no reel ${slug}`);
  const at = new Date().toISOString();
  const row = (file: string, bytes: number): ArchivedFile => ({ file, bytes, rule: "rejected", at });
  const f = d.film;
  const rows: ArchivedFile[] = [
    ...(f === undefined ? [] : [f.renders.desktop, f.renders.phone, f.copies.desktop, f.copies.phone].flatMap((x) => (x === undefined ? [] : [row(x.file, x.bytes)]))),
    ...(f?.bed === undefined ? [] : [row(f.bed.file, 0)]),
    ...(d.strip.length > 0 ? [row("thumbs/", 0), row("poster.jpg", 0)] : []),
  ];
  return ok({ slug, dry: true, recorded: d.stage === "dropped" ? "already" : f === undefined ? "mark" : "drop", deleted: rows, bytes: rows.reduce((n, r) => n + r.bytes, 0), slots: [], kept: 6 });
}

const reject = action("reel reject", rejectInput, async (i, who): Promise<Result<RejectReport>> => {
  if (SIDE === "fixture") return i.dry === true ? fixturePlan(i.slug) : err("refused", "the fixture side deletes nothing: GRAVITONE_PRODUCE_SIDE=fixture");
  return rejectReel(i.slug, { by: "operator", who: "uid" in who ? who.uid : "operator", ...(i.reason === undefined ? {} : { reason: i.reason }), ...(i.reasons === undefined ? {} : { reasons: i.reasons }), ...(i.dry === undefined ? {} : { dry: i.dry }) });
});

export async function rejectReelAction(input: RejectActInput): Promise<ActionResult<RejectReport>> {
  return reject(input);
}
