import type { Game } from "@gt/domain/game";

import { foreground } from "./draw.ts";

// A SCREENS ART ASK, SPLIT ACROSS THE SEAT (spark games S2 WP4). 326 screens x 3 variants is ~900 Codex turns, ~30 h on
// one slot; seat.text leases LANE_CAPACITY slots, so one confirm launches up to that many jobs, each a resumable chunk
// (the kernel plans a job as its missing steps, and every variant step re-reads game.json and skips a variant it holds).
//
// Sheets and plates are drawn ONCE: every sheet and plate the ask draws rides in the first chunk, with the variants of
// every screen that needs one of them - two chunks drawing the same missing plate at once would each draw it, and the
// later write would leave screens drawn against a plate the game no longer holds. The other screens, whose plate and
// foreground sheets are already held, split into the remaining chunks, contiguous in screen order and balanced by
// variant count; a screen's variants stay together. A re-ask after a chunk finishes prices only what is still missing,
// so the next confirm splits that.

export type VariantRef = { readonly screenId: string; readonly variantId: string };
export type ArtChunk = { readonly sheets: readonly string[]; readonly plates: readonly string[]; readonly variants: readonly VariantRef[] };

/** The ask's work as at most `slots` chunks, the first carrying every sheet and plate; empty chunks are left out. */
export function artChunks(g: Game, work: ArtChunk, slots: number): readonly ArtChunk[] {
  const n = Math.max(1, Math.floor(slots));
  const sheets = new Set(work.sheets);
  const plates = new Set(work.plates);
  const needsDraw = (screenId: string): boolean => {
    const s = g.screens.find((x) => x.id === screenId);
    if (s === undefined) return true;
    return plates.has(s.locationId) || foreground(g, s).some((r) => sheets.has(r.id));
  };
  const first: VariantRef[] = [];
  const groups: VariantRef[][] = [];
  const at = new Map<string, VariantRef[]>();
  for (const v of work.variants) {
    if (needsDraw(v.screenId)) {
      first.push(v);
      continue;
    }
    let grp = at.get(v.screenId);
    if (grp === undefined) {
      grp = [];
      at.set(v.screenId, grp);
      groups.push(grp);
    }
    grp.push(v);
  }
  const lead: ArtChunk = { sheets: work.sheets, plates: work.plates, variants: first };
  const leadEmpty = lead.sheets.length === 0 && lead.plates.length === 0 && lead.variants.length === 0;
  const rest = n - (leadEmpty ? 0 : 1);
  const out: ArtChunk[] = leadEmpty ? [] : [lead];
  if (rest <= 0) return [{ ...lead, variants: [...first, ...groups.flat()] }];
  const total = groups.reduce((m, grp) => m + grp.length, 0);
  let done = 0;
  let k = 0;
  let cur: VariantRef[] = [];
  for (const grp of groups) {
    cur.push(...grp);
    done += grp.length;
    // Close a chunk once it reaches its even share of what is left; the last one takes the remainder.
    if (k < rest - 1 && done >= ((k + 1) * total) / rest) {
      out.push({ sheets: [], plates: [], variants: cur });
      cur = [];
      k += 1;
    }
  }
  if (cur.length > 0) out.push({ sheets: [], plates: [], variants: cur });
  return out;
}
