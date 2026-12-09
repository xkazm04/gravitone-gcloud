import type { Screen } from "@gt/domain/game";
import type { LiveRun, LiveScreen } from "@gt/domain/gameWorld";
import type { Walk } from "@gt/domain/gamePlay";

// THE LIVE WORLD IN THE PLAYER (spark dating-sim WP-0): the seams the player is handed. As with the live seam
// (../live/seam.ts), the player never reaches a model or a store: the studio passes these over its server actions; a web
// build never does, and without them a world game plays only its written screens.

/** The next live scene after the walk, written while the player reads (or the landmark the director forces, as an
 *  `s-` id with no screen). Null: no scene this time - the written way on is taken. */
export type WorldSeam = (i: { readonly runId?: string; readonly walk: Walk }) => Promise<{ readonly run: LiveRun; readonly next: LiveScreen | { readonly landmark: Screen["id"] } } | null>;

/** A live scene's picture: a bank hit at once, or a draw that lands later. `pending` = drawing; ask again. */
export type PaintSeam = (i: { readonly runId: string; readonly screenId: string }) => Promise<{ readonly blobSha: string } | { readonly pending: true } | null>;
