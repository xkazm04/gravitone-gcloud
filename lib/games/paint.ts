import { err, type Result } from "@gt/domain/errors";

// LATE PAINT (spark dating-sim WP-C): a live scene's picture. Bank first (./bank.ts lookup); on a miss, one Codex draw on
// the seat ($0, no receipt: the owner's own play, capped by mechanics `world.paintsPerRun`) with the place's plate and the
// foreground roles' sheets as references (./draw.ts), filed in the bank and named on the run. A draw already running for
// the screen is answered `pending`; the player shows the prepared still and fades the picture in when it lands.

export type PaintAnswer = { readonly blobSha: string } | { readonly pending: true } | null;

export async function paintFor(slug: string, runId: string, screenId: string): Promise<Result<PaintAnswer>> {
  void slug;
  void runId;
  void screenId;
  return err("unavailable", "late paint is not built yet (spark dating-sim WP-C)");
}
