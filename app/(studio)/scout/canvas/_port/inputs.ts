import { z } from "zod";

import { GENRES } from "@gt/domain/release";

import { ANCHOR_KINDS } from "../_canvas/tables.ts";
import type { CanvasPort } from "./contract.ts";

// THE CANVAS PORT'S INPUT DOORS - one zod schema per write the port takes. The Server Actions (./actions.ts) parse
// the screen's calls through them, and the agent door (app/_server/mcp/tools/canvas.ts) parses a proposal's input
// through the SAME schema before it is filed: a proposal the person accepts is a call the screen could have made.
// Moved out of actions.ts (spark canvas-agent) because a "use server" module may export only async functions.

export const nodeId = z.string().min(1).max(200);
export const packet = z.string().min(1).max(120);
export const stance = z.enum(["more", "turn", "less", "stop", ""]);
export const decision = z.object({ voice: z.string().min(1).max(20), music: z.string().min(1).max(20), sound: z.string().min(1).max(20) });
export const reason = z.string().min(1).max(64);
/** A record's present values only (zod's record admits undefined). */
export const shares = (r: Readonly<Record<string, number | undefined>>): Record<string, number> => Object.fromEntries(Object.entries(r).filter((e): e is [string, number] => e[1] !== undefined));

export const verdictsIn = z.object({
  changes: z.array(z.object({ node: nodeId, verdict: z.enum(["keep", "reject"]).nullable(), reasons: z.array(reason).max(11), note: z.string().max(2000).optional() })).min(1).max(500),
});
export const undoIn = z.object({ packet });
export const commitIn = z.object({ packets: z.array(packet).min(1).max(40) });
export const noteIn = z.object({ kind: z.enum(ANCHOR_KINDS), key: z.string().min(1).max(300), name: z.string().min(1).max(200), text: z.string().max(2000), stance });
export const unnoteIn = z.object({ id: z.string().min(1).max(64) });
export const goalIn = z.object({ text: z.string().max(2000), targets: z.array(z.object({ channel: z.string().min(1).max(16), n: z.number().int().min(0).max(20) })).max(20) });
export const pauseIn = z.object({ ref: z.string().min(1).max(200), paused: z.boolean() });
export const splitIn = z.object({ audience: z.record(z.string().min(1).max(40), z.number()) });
export const audioIn = z.discriminatedUnion("verb", [
  z.object({ verb: z.literal("brief"), nodes: z.array(nodeId).min(1).max(200) }),
  z.object({ verb: z.literal("decide"), node: nodeId, decision }),
  z.object({ verb: z.literal("run"), nodes: z.array(nodeId).min(1).max(200), toCalendar: z.boolean(), cadence: z.number().int().min(1).max(30) }),
  z.object({ verb: z.literal("schedule"), nodes: z.array(nodeId).min(1).max(200), cadence: z.number().int().min(1).max(30) }),
  z.object({ verb: z.literal("move"), slot: z.string().min(1).max(220), by: z.number().int().min(-60).max(60) }),
  z.object({ verb: z.literal("cancel"), slot: z.string().min(1).max(220) }),
  z.object({ verb: z.literal("publish"), slot: z.string().min(1).max(220) }),
]);
export const swapIn = z.object({ production: z.string().min(1).max(120), core: z.string().min(1).max(120) });
export const productionVerdictIn = z.object({ production: z.string().min(1).max(120), node: nodeId, verdict: z.enum(["keep", "reject"]).nullable(), reasons: z.array(reason).max(11), note: z.string().max(2000).optional() });
/** Spark song-genre-and-mp3. Screen-only writes: not in PORT_INPUTS, so the agent door cannot propose them. */
export const songClipId = z.string().regex(/^sc-[0-9a-f]{10}$/, "a Suno clip id is sc- and 10 hex");
export const songGenreIn = z.object({ clipId: songClipId, genre: z.string().trim().min(1).max(40), releaseGenre: z.enum(GENRES) });
export const songAttachIn = z.object({ clipId: songClipId, path: z.string().trim().min(1).max(1024) });
/** Spark audio-compose-unify WP3b, screen-only too. A patch is the shape only: saveTrackFacts's own door judges it. */
export const songIn = z.strictObject({ clipId: songClipId });
export const songSaveIn = z.strictObject({ clipId: songClipId, patch: z.record(z.string(), z.unknown()) });

/** A write's input door, by port verb: what a proposal of that verb must parse through. */
export const PORT_INPUTS = {
  verdicts: verdictsIn,
  undo: undoIn,
  commit: commitIn,
  note: noteIn,
  unnote: unnoteIn,
  goal: goalIn,
  pause: pauseIn,
  split: splitIn,
  audio: audioIn,
  swapAccept: swapIn,
  productionVerdict: productionVerdictIn,
} as const satisfies Partial<Record<keyof CanvasPort, z.ZodType>>;
