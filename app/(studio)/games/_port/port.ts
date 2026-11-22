import "server-only";

// THE SEAM: which side /games reads. ONE switch, the produce ports' (../../projects/_port/port.ts):
// GRAVITONE_PRODUCE_SIDE=fixture moves the whole studio into its fixture universe at once.
import { fixtureGames } from "./fixture.ts";
import { realGames } from "./real.ts";
import type { GamesPort } from "./types.ts";

export const SIDE: "fixture" | "real" = process.env["GRAVITONE_PRODUCE_SIDE"] === "fixture" ? "fixture" : "real";

export function serverGames(): GamesPort {
  return SIDE === "fixture" ? fixtureGames : realGames;
}
