"use server";

// THE MASTER STAGE'S ACTS (spark audio-compose-unify S2) as Server Actions through the one action core
// (app/_server/action.ts: who, the input door, the body, the envelope; `money` key use, because each act writes). The
// bodies and their doors are ./actsCore.ts's. The answers are MasterAnswer (./view.ts): an ActionResult's error is
// flattened to its sentence, so the stage reads one shape. NOTHING HERE SPAWNS: run queues a job the worker drives.
import type { ActionResult } from "../../../../_server/actionCore.ts";
import { action } from "../../../../_server/action.ts";
import { actorOf } from "../../../../../lib/principal.ts";
import { keepBody, keepInput, runBody, runInput, swapBody, swapInput } from "./actsCore.ts";
import type { MasterAnswer } from "./view.ts";

const runAction = action("audio master run", runInput, (i, who) => runBody(i, actorOf(who)));
const keepAction = action("audio master keep", keepInput, (i, who) => keepBody(i, actorOf(who)));
const swapAction = action("audio master swap", swapInput, (i, who) => swapBody(i, actorOf(who)));

const flat = <T,>(r: ActionResult<T>): MasterAnswer<T> => (r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error.error });

export async function runMasterAct(q: { readonly takeId: string }): Promise<MasterAnswer<{ readonly runId: string }>> {
  return flat(await runAction(q));
}

export async function keepMasterAct(q: { readonly sourceId: string; readonly masterId: string; readonly choice: "master" | "original" }): Promise<MasterAnswer<{ readonly keptId: string }>> {
  return flat(await keepAction(q));
}

/** The release wizard's way in: the release's track moved from the source to the kept master. */
export async function swapMasterAct(q: { readonly release: string; readonly from: string; readonly to: string }): Promise<MasterAnswer<{ readonly release: string; readonly stale: boolean }>> {
  return flat(await swapAction(q));
}
