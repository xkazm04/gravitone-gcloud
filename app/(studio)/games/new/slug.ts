// The new-game form's pure half: the slug a title suggests, in the game slug's alphabet (@gt/domain/game.schema
// GAME_SLUG_RE: a-z, 0-9 and dashes, 2 to 64, starting with a letter or digit). The store holds the rule; this only
// proposes a slug that passes it.

export const SLUG_MAX = 64;

/** A title as a game slug: lower case, letters and digits joined by single dashes, at most 64. */
export function gameSlugOf(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
}
