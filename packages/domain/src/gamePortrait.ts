import type { Portrait, Role } from "./game.ts";
import type { Pose } from "./gameStaging.ts";

// WHICH PORTRAIT STANDS BESIDE A LINE (spark game-engine WP-D): the line's pose, else the role's neutral one, else none.
// Never another feeling: a glad face beside an afraid line says something the writer did not. Pure, for the player.

/** The role's portrait in `pose` (absent = neutral), or neutral's, or undefined when neither is drawn. */
export function portraitFor(role: Pick<Role, "portraits"> | undefined, pose: Pose | undefined): Portrait | undefined {
  const held = role?.portraits ?? [];
  return held.find((p) => p.pose === (pose ?? "neutral")) ?? held.find((p) => p.pose === "neutral");
}
