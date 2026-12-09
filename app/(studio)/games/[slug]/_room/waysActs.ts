// THE WAYS DESK'S ACTS AS THE ROOM HOLDS THEM (tiger C4): the Server Actions of ../_actions/ways.ts, handed to the desk by the
// room (and to the room by its page) as props, never imported by value.
import type { AsIf } from "../../../../../lib/games/ways.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { ActDone } from "../_actions/inputs.ts";
import type { AsIfInput, PenBackInput, WayDoneWire, WayInput } from "../_actions/ways.ts";

type Act<I, T> = (input: I) => Promise<ActionResult<T>>;

export type WaysActs = {
  /** One edit of a way or a line's condition kept: its fields are the owner's from then on. */
  readonly keep: Act<WayInput, WayDoneWire>;
  /** The edit played on a copy of the game as written now: what it would change. Writes nothing. */
  readonly asIf: Act<AsIfInput, AsIf>;
  /** Pen marks handed back to the agent. */
  readonly handBack: Act<PenBackInput, ActDone>;
};
