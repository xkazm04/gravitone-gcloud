"use server";

// THE SCOUT CANVAS'S SERVER ACTIONS - the CanvasPort the island calls (./contract.ts), over whichever side ./port.ts
// switches to. Each goes through the one action wrapper (app/_server/action.ts): who first, with `money` key use (a
// verdict, a note, a goal or a reel's road is a write the studio acts on), then the input through its zod door, then the
// body. The door checks shape; each store's own door speaks for what a value may be, and its refusal reaches the screen
// in its words.

import { z } from "zod";

import { action } from "../../../../_server/action.ts";
import type { Principal } from "../../../../../lib/principal.ts";
import type { CanvasPort } from "./contract.ts";
import { serverCanvas } from "./port.ts";
import type { TrackFactsPatch } from "@gt/domain/track";

import { audioIn, commitIn, goalIn, noteIn, pauseIn, productionVerdictIn, shares, songAttachIn, songGenreIn, songIn, songSaveIn, splitIn, swapIn, undoIn, unnoteIn, verdictsIn } from "./inputs.ts";

type In<K extends keyof CanvasPort> = Parameters<CanvasPort[K]>[0];
type Out<K extends keyof CanvasPort> = ReturnType<CanvasPort[K]>;

/** The ledger names the principal's uid; the shared secret names nobody, so the operator. */
const by = (p: Principal): string => ("uid" in p ? p.uid : "operator");
const uid = (p: Principal): string | undefined => ("uid" in p ? p.uid : undefined);



const verdictsAction = action("canvas verdicts", verdictsIn, (i, who) => serverCanvas().verdicts(i.changes, uid(who)));
const undoAction = action("canvas undo", undoIn, (i, who) => serverCanvas().undo(i.packet, uid(who)));
const commitAction = action("canvas commit", commitIn, (i, who) => serverCanvas().commit(i.packets, uid(who)));
const noteAction = action("canvas note", noteIn, (i, who) => serverCanvas().note({ kind: i.kind, key: i.key, name: i.name, text: i.text, stance: i.stance }, by(who)));
const unnoteAction = action("canvas unnote", unnoteIn, (i) => serverCanvas().unnote(i.id));
const goalAction = action("canvas goal", goalIn, (i) => serverCanvas().goal(i));
const pauseAction = action("canvas pause", pauseIn, (i, who) => serverCanvas().pause(i.ref, i.paused, by(who)));
const splitAction = action("canvas split", splitIn, (i, who) => serverCanvas().split(shares(i.audience), by(who)));
const productionsAction = action("canvas productions", z.object({}), () => serverCanvas().productions());
const coresAction = action("canvas cores", z.object({}), () => serverCanvas().cores());
const swapPreviewAction = action("canvas swap preview", swapIn, (i) => serverCanvas().swapPreview(i));
const swapAcceptAction = action("canvas swap accept", swapIn, (i) => serverCanvas().swapAccept(i));
const productionVerdictAction = action("canvas production verdict", productionVerdictIn, (i) => serverCanvas().productionVerdict({ production: i.production, node: i.node, verdict: i.verdict, reasons: i.reasons, ...(i.note === undefined ? {} : { note: i.note }) }));
const audioAction = action("canvas audio", audioIn, (i) => serverCanvas().audio(i));

export async function canvasVerdictsAction(input: In<"verdicts">): Out<"verdicts"> {
  return verdictsAction(input);
}
export async function canvasUndoAction(input: In<"undo">): Out<"undo"> {
  return undoAction(input);
}
export async function canvasCommitAction(input: In<"commit">): Out<"commit"> {
  return commitAction(input);
}
export async function canvasNoteAction(input: In<"note">): Out<"note"> {
  return noteAction(input);
}
export async function canvasUnnoteAction(input: In<"unnote">): Out<"unnote"> {
  return unnoteAction(input);
}
export async function canvasGoalAction(input: In<"goal">): Out<"goal"> {
  return goalAction(input);
}
export async function canvasPauseAction(input: In<"pause">): Out<"pause"> {
  return pauseAction(input);
}
export async function canvasSplitAction(input: In<"split">): Out<"split"> {
  return splitAction(input);
}
export async function canvasAudioAction(input: In<"audio">): Out<"audio"> {
  return audioAction(input);
}
export async function canvasProductionsAction(): Out<"productions"> {
  return productionsAction({});
}
export async function canvasCoresAction(): Out<"cores"> {
  return coresAction({});
}
export async function canvasSwapPreviewAction(input: In<"swapPreview">): Out<"swapPreview"> {
  return swapPreviewAction(input);
}
export async function canvasSwapAcceptAction(input: In<"swapAccept">): Out<"swapAccept"> {
  return swapAcceptAction(input);
}
export async function canvasProductionVerdictAction(input: In<"productionVerdict">): Out<"productionVerdict"> {
  return productionVerdictAction(input);
}

const songGenreAction = action("canvas song genre", songGenreIn, (i) => serverCanvas().songGenre(i));
const songAttachAction = action("canvas song attach", songAttachIn, (i) => serverCanvas().songAttach(i));

export async function canvasSongGenreAction(input: In<"songGenre">): Out<"songGenre"> {
  return songGenreAction(input);
}
export async function canvasSongAttachAction(input: In<"songAttach">): Out<"songAttach"> {
  return songAttachAction(input);
}

// Spark audio-compose-unify WP3b: the shared track menu's acts on a song.
const songFactsAction = action("canvas song facts", songIn, (i) => serverCanvas().songFacts(i));
const songSaveAction = action("canvas song save", songSaveIn, (i) => serverCanvas().songSave({ clipId: i.clipId, patch: i.patch as TrackFactsPatch }));
const songArchiveAction = action("canvas song archive", songIn, (i) => serverCanvas().songArchive(i));
const songRestoreAction = action("canvas song restore", songIn, (i) => serverCanvas().songRestore(i));

export async function canvasSongFactsAction(input: In<"songFacts">): Out<"songFacts"> {
  return songFactsAction(input);
}
export async function canvasSongSaveAction(input: In<"songSave">): Out<"songSave"> {
  return songSaveAction(input);
}
export async function canvasSongArchiveAction(input: In<"songArchive">): Out<"songArchive"> {
  return songArchiveAction(input);
}
export async function canvasSongRestoreAction(input: In<"songRestore">): Out<"songRestore"> {
  return songRestoreAction(input);
}
