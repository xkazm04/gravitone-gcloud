// WHICH LOOK EACH DRAWN SCREEN WAS DRAWN IN (spark games S3 WP-L4), pure: a game's screens counted by the art style
// their shown picture was drawn in (the picked variant, else the first), the count the input bay shows on each art
// input. A variant records its style (`artId`) at draw time; one drawn before that, or in the game's own look, has
// none and counts as the game's own (OWN_ART, named by the picked concept). Changing the pick changes new draws only,
// so after a change these are the facts that say what the screens already hold.
import type { Game } from "@gt/domain/game";
import { OWN_ART } from "@gt/domain/gameLook";

export type DrawnLook = { readonly id: string; readonly name: string; readonly n: number };

export function drawnLooks(g: Game, art: readonly { readonly id: string; readonly name: string }[]): readonly DrawnLook[] {
  const n = new Map<string, number>();
  for (const s of g.screens) {
    const v = s.image?.variants.find((x) => x.id === s.image?.picked) ?? s.image?.variants[0];
    if (v === undefined) continue;
    const id = v.artId ?? OWN_ART;
    n.set(id, (n.get(id) ?? 0) + 1);
  }
  const own = g.concepts.find((c) => c.picked === true)?.title ?? "the game's own look";
  return [...n].map(([id, count]) => ({ id, n: count, name: art.find((a) => a.id === id)?.name ?? (id === OWN_ART ? own : id) }));
}
