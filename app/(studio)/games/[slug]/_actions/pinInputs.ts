// THE PIN'S DOORS (tiger C1): a pin from play - the owner's few words, the screen, and the walk to it (picks, failed rolls, the
// choice or line pressed there) - and a walk kept from the owner's hatch with its failed rolls. A plain module: a "use
// server" file may export only async functions. The walk's own shape is the say's (@gt/domain/game.schema gameSaySchema).
import { z } from "zod";

import { GAME_MAX, PIN_NOTE_MAX } from "@gt/domain/game";
import { GAME_SLUG_RE } from "@gt/domain/game.schema";

const slug = z.string().regex(GAME_SLUG_RE);
const screenId = z.string().regex(/^s-[0-9]{1,5}$/);
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const picks = z.array(id).max(500);
const fails = z.array(z.number().int().min(0).max(499)).min(1).max(500);

export const pinInput = z.strictObject({
  slug,
  text: z.string().trim().min(1).max(PIN_NOTE_MAX),
  focus: screenId,
  walk: z.strictObject({ picks, fails: fails.optional(), lineId: id.optional(), choiceId: id.optional() }).optional(),
});
export const keepWalkAtInput = z.strictObject({ slug, name: z.string().trim().min(1).max(GAME_MAX.title), picks, fails: fails.optional(), screenId });

export type PinActInput = z.input<typeof pinInput>;
export type KeepWalkAtInput = z.input<typeof keepWalkAtInput>;
