// A PRODUCTION'S MIX (spark audio-control): the `productions.mix` column (./schema.ts migration 5) and the remix's
// supersede.
//
// The mix is rewritten in place and every write appends ONE `production.mix` event naming what it touched: the row is
// the state, the ledger is its history. A write is merged, never replaced wholesale, so the screen nudging one clip and
// an agent levelling another do not erase each other. The RESULT is what is validated (`productionMixSchema`): a merge
// that would leave a clip out of bounds, a duplicate id or an effect without its start is refused whole.

import { parseAt } from "@gt/domain/door";
import { AppError, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { PRODUCTION_EVENTS, type Production, type ProductionCut } from "@gt/domain/production";
import { mixPatchSchema, productionMixSchema, type MixBus, type MixClip, type MixPatch, type ProductionMix } from "@gt/domain/production.mix";

import { append } from "../events.ts";
import type { Tx } from "../store.ts";
import { readCut, readProduction } from "./store.ts";

function must<T>(r: Result<T>): T {
  if (!r.ok) throw r.error;
  return r.value;
}

const MIX_STAGES: ReadonlySet<Production["stage"]> = new Set(["audio", "cutting"]);

/** Drops the listed keys from a record; the absent key IS the automatic value. */
function without<T extends object>(v: T, keys: readonly string[]): T {
  const out: Partial<T> = { ...v };
  for (const k of keys) delete out[k as keyof T];
  return out as T;
}

/** Merge a patch into the production's mix. Operator or agent; refused unless the stage is `audio` or `cutting`;
 *  an effect's take is not checked here (the door that places it checks the sound store). Emits `production.mix`. */
export function setMixIn(t: Tx, id: string, patch: MixPatch, actor: Actor): ProductionMix {
  if (actor.kind !== "operator" && actor.kind !== "agent") throw new AppError("refused", `production: only the operator or an agent sets the mix (${actor.kind} ${actor.id} tried)`);
  const v = must(parseAt("mix patch", mixPatchSchema, patch));
  const p = readProduction(t, id);
  if (p === undefined) throw new AppError("not-found", `production: no ${id}`);
  if (!MIX_STAGES.has(p.stage)) throw new AppError("refused", `production: ${id} is at ${p.stage}; the mix is set at audio or cutting`);

  const roles = new Set(p.roles.map((r) => r.id));
  const clips = new Map<string, MixClip>((p.mix?.clips ?? []).map((c) => [c.id, c]));
  for (const c of v.clips ?? []) {
    if (c.kind === "line" && (c.roleId === undefined || !roles.has(c.roleId))) throw new AppError("refused", `production: ${id} has no role ${c.roleId ?? "(none)"}; a line clip names one of its roles`);
    const was = clips.get(c.id);
    clips.set(c.id, was === undefined ? c : { ...was, ...c });
  }
  for (const r of v.reset ?? []) {
    const was = clips.get(r.id);
    if (was === undefined) throw new AppError("not-found", `production: ${id}'s mix has no ${r.id} to reset`);
    clips.set(r.id, without(was, r.keys));
  }
  for (const clipId of v.remove ?? []) {
    if (!clips.delete(clipId)) throw new AppError("not-found", `production: ${id}'s mix has no ${clipId} to remove`);
  }
  const bus: MixBus = without({ ...(p.mix?.bus ?? {}), ...(v.bus ?? {}) }, v.resetBus ?? []);

  const next = must(parseAt(`production ${id} mix`, productionMixSchema, { clips: [...clips.values()], bus, updatedAt: t.at, updatedBy: actor.id }));
  t.run("UPDATE productions SET mix = ? WHERE id = ?", JSON.stringify(next), id);
  const changed = [...new Set([...(v.clips ?? []).map((c) => c.id), ...(v.reset ?? []).map((r) => r.id)])];
  append(t, { actor, type: PRODUCTION_EVENTS.mix, subject: { kind: "production", id }, data: { changed, removed: [...(v.remove ?? [])], bus: v.bus !== undefined || (v.resetBus ?? []).length > 0 } });
  const stored = readProduction(t, id)?.mix;
  if (stored === undefined) throw new AppError("internal", `production: the mix did not land on ${id}`);
  return stored;
}

/** The next free `sfx:<n>` on a production's mix. */
export function nextSfxClipId(mix: ProductionMix | undefined): string {
  const ns = (mix?.clips ?? []).filter((c) => c.kind === "sfx").map((c) => Number(c.id.slice("sfx:".length)));
  return `sfx:${Math.max(0, ...ns) + 1}`;
}

/** A cut waiting on the Board leaves it for a remix: on-board -> superseded. Any other state is left as it is
 *  (returned unchanged). Emits `production.cut` {cut, state: "superseded", by}. */
export function supersedeCutIn(t: Tx, id: string, cutId: string, byCutId: string, actor: Actor): ProductionCut {
  const cut = readCut(t, id, cutId);
  if (cut === undefined) throw new AppError("not-found", `production: ${id} has no ${cutId}`);
  if (readCut(t, id, byCutId) === undefined) throw new AppError("not-found", `production: ${id} has no ${byCutId} to supersede ${cutId} with`);
  if (cut.state !== "on-board") return cut;
  // video and packet_id stay: what the Board was shown remains readable beside the cut that replaced it.
  t.run("UPDATE production_cuts SET state = 'superseded' WHERE production_id = ? AND id = ?", id, cutId);
  append(t, { actor, type: PRODUCTION_EVENTS.cut, subject: { kind: "production", id }, data: { cut: cutId, state: "superseded", by: byCutId } });
  const done = readCut(t, id, cutId);
  if (done === undefined) throw new AppError("internal", `production: ${cutId} vanished from ${id}`);
  return done;
}
