import { err, type Result } from "@gt/domain/errors";
import type { Bank, BankEntry, ShotCard } from "@gt/domain/gameBank";

import type { ReasonFn } from "./live.ts";

// THE PICTURE BANK (spark dating-sim WP-C): `<GAMES_STORE_DIR>/<slug>/bank.json` through @gt/domain/gameBank.schema.
// `lookup` = hard key -> word rank (@gt/domain/gameBank rankShots) -> one `game-bank-match` seat turn over the top three
// (pipeline/GAME-BANK-PROMPT.md); a hit counts a use. `file` adds a drawn picture. This interface is the seam a hosted
// service implements later (owner, 2026-12-09: "bank ready, service later").

export type BankDeps = { readonly reason?: ReasonFn; readonly template?: string };

export type PictureBank = {
  readonly read: (slug: string) => Result<Bank>;
  readonly lookup: (slug: string, shot: ShotCard, d?: BankDeps) => Promise<Result<BankEntry | null>>;
  readonly file: (slug: string, e: Omit<BankEntry, "id" | "uses">) => Result<BankEntry>;
};

const notYet = (): Result<never> => err("unavailable", "the picture bank is not built yet (spark dating-sim WP-C)");

export const localBank: PictureBank = {
  read: () => notYet(),
  lookup: async () => notYet(),
  file: () => notYet(),
};
