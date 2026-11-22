import { err, type Result } from "@gt/domain/errors";

// WHAT A GAME ASKS THE KERNEL TO MAKE (spark games). The outside agent never spends: it calls these through the MCP
// door (WP2) and gets a RECEIPT back; the owner confirms it in the app (S2) or a confirm call. WP3 fills the bodies
// with the producers `game-art` (Codex on the seat, $0, references: a location plate + up to two role sheets) and
// `game-lines` (ElevenLabs v3 in the role's cast voice, priced per character). WP0 STUBS: the signatures are the
// contract.

/** What to draw. `cast` = an invariant sheet per role without one; `locations` = a plate per location without one;
 *  `screens` = three variants per screen (every screen without a picked variant, or the named ones). Sheets and plates
 *  a screen needs are drawn first, in the background, unasked. */
export type ArtScope =
  | { readonly kind: "cast" }
  | { readonly kind: "locations" }
  | { readonly kind: "screens"; readonly screenIds?: readonly string[] };

/** What to voice. `uncovered` = every line with no take (optionally only on the named screens); `line` = one line,
 *  a new take (the screen modal's regenerate). */
export type LineScope =
  | { readonly kind: "uncovered"; readonly screenIds?: readonly string[] }
  | { readonly kind: "line"; readonly screenId: string; readonly lineId: string };

/** A priced ask, not yet launched. `usd` is 0 for seat work; `units` = draws or characters. */
export type GameAsk = {
  readonly receiptId: string;
  readonly producer: "game-art" | "game-lines";
  readonly units: number;
  readonly usd: number;
  /** One line, the work's subject: "41 screens x 3 variants on the Codex seat". */
  readonly what: string;
};

export function askArt(_slug: string, _scope: ArtScope): Result<GameAsk> {
  return err("unavailable", "game-art: WP3 has not landed.");
}

export function askLines(_slug: string, _scope: LineScope): Result<GameAsk> {
  return err("unavailable", "game-lines: WP3 has not landed.");
}

/** Launches a receipt the owner confirmed (never the agent). `mode` live arms spend; dry runs stand-ins. */
export function confirmAsk(_receiptId: string, _mode: "dry" | "live"): Result<{ readonly jobIds: readonly string[] }> {
  return err("unavailable", "game jobs: WP3 has not landed.");
}
