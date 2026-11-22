// WHAT EVERY PIECE OF THE NEW-REEL CONVERSATION READS (WP-C): the thread, the card and its setter, an image's address,
// and the page's two acts a proposal runs - each a Server Action handed down as a prop, never imported here.

import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { MoodboardLaunch } from "../../../../../lib/producers/reelMoodboard.ts";
import type { MoodboardTechnique } from "../../../../../lib/reel/moodboard.ts";
import type { Draft, MoodImage } from "../_agent/kinds.ts";
import type { ReelThread } from "./useReelThread.ts";

export type MoodboardAsk = {
  readonly draft: { readonly title: string; readonly hook: string; readonly path: string; readonly transcript?: string };
  readonly technique?: MoodboardTechnique;
  readonly proposal?: string;
  readonly token?: string;
};
export type MoodboardFn = (input: MoodboardAsk) => Promise<ActionResult<MoodboardLaunch>>;

export type ReelCtx = {
  readonly thread: ReelThread;
  readonly draft: Draft;
  readonly setDraft: (d: Draft) => void;
  /** An image's src: its blob, or the fixture's stand-in picture. */
  readonly srcOf: (img: MoodImage) => string;
  readonly moodboard: MoodboardFn;
  /** Make the reel from a card: null when it is made (the page moves to it), else the refusal's sentence. */
  readonly create: (d: Draft) => Promise<string | null>;
  /** The card's own save refused, in the side's words; null while it saves. */
  readonly saveError: string | null;
};
