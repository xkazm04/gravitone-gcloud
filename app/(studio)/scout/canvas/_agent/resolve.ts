import "server-only";

// THE IDS A PROPOSAL OR A VIEW OP NAMES, RESOLVED AGAINST THE LIVE SCENE (spark canvas-agent). A proposal the person
// accepts runs the screen's own act, so every id inside it must be one the screen could have pressed on: a node on
// the map, a packet an item is in, an anchor a note can pin to, a river's group, a slot a reel holds, a production
// on the street. The answer is the reason it does not resolve, or null (registry prompt-safety
// model-output-as-untrusted: nothing an agent names is acted on until it resolves).
//
// What the scene cannot hold - the operator's notes and the character cores - comes in `known`; absent, those ids are
// held to their shape only (the person's press then meets the side's own refusal).
import type { Production } from "@gt/domain/productionGraph";

import { anchorPoint } from "../_canvas/scene/scopes.ts";
import type { Scene } from "../_canvas/scene/types.ts";
import type { PlaceRef, Proposal, ViewOp } from "./kinds.ts";
import { resolvePlace } from "./place.ts";

/** Ids the door cannot read from the scene, read by the caller from the same view. */
export type Known = { readonly notes?: readonly string[]; readonly cores?: readonly string[] };

export const productionsOf = (scene: Scene): Production[] => scene.rivers.flatMap((r) => (r.prod === null ? [] : [r.prod]));
const productionOf = (scene: Scene, id: string): Production | undefined => productionsOf(scene).find((p) => p.id === id);

const packetsOf = (scene: Scene): Set<string> => new Set(scene.items.flatMap((it) => (it.node === null ? [] : [it.node.packet])));
const slotsOf = (scene: Scene): Set<string> => new Set(scene.items.flatMap((it) => (it.audio?.slot == null ? [] : [it.audio.slot.id])));

export const placeFault = (scene: Scene, ref: PlaceRef): string | null => (resolvePlace(scene, ref) === null ? `no ${ref.type} ${ref.id} on the map` : null);
const nodeFault = (scene: Scene, id: string): string | null => (scene.itemBy.has(id) ? null : `no item ${id} on the map`);
const reelFault = (scene: Scene, id: string): string | null => {
  const it = scene.itemBy.get(id);
  return it === undefined ? `no item ${id} on the map` : it.audio === null ? `${id} is not a reel on the road to the calendar` : null;
};
const first = (faults: readonly (string | null)[]): string | null => faults.find((f) => f !== null) ?? null;

function productionFault(scene: Scene, id: string, writes: boolean): string | null {
  const p = productionOf(scene, id);
  if (p === undefined) return `no production ${id} on the street`;
  return writes && p.readOnly === true ? `production ${id} is another device's (${p.ownerName ?? p.owner ?? "foreign"}); it is shown, never changed here` : null;
}

const coreFault = (known: Known, core: string): string | null => (known.cores === undefined || known.cores.includes(core) ? null : `no character core ${core}`);

/** Why a proposal's ids do not resolve, or null. */
export function proposalFault(scene: Scene, p: Proposal, known: Known): string | null {
  switch (p.verb) {
    case "verdicts":
      return first(p.input.changes.map((c) => nodeFault(scene, c.node)));
    case "undo":
      return packetsOf(scene).has(p.input.packet) ? null : `no packet ${p.input.packet} holds an item on the map`;
    case "commit": {
      const held = packetsOf(scene);
      return first(p.input.packets.map((k) => (held.has(k) ? null : `no packet ${k} holds an item on the map`)));
    }
    case "note":
      return anchorPoint(scene, { kind: p.input.kind, key: p.input.key }) === null ? `no ${p.input.kind} anchor ${p.input.key} on the map` : null;
    case "unnote":
      return known.notes === undefined || known.notes.includes(p.input.id) ? null : `no note ${p.input.id}`;
    case "goal":
      return first(p.input.targets.map((t) => (scene.chanById.has(t.channel) ? null : `no channel ${t.channel}`)));
    case "pause":
      // The screen pauses a river by its graph group (`<audience>/<genre>`), which is what the steer holds.
      return scene.rivers.some((r) => r.group === p.input.ref) ? null : `no river has the group ${p.input.ref} (pause names a river's group, <audience>/<genre>, not its key)`;
    case "split":
      // Audiences are the steer's door's to judge (lib/foundry/scout/steer.ts); the scene has no list of them.
      return null;
    case "audio": {
      const i = p.input;
      switch (i.verb) {
        case "brief":
        case "run":
        case "schedule":
          return first(i.nodes.map((n) => reelFault(scene, n)));
        case "decide":
          return reelFault(scene, i.node);
        case "move":
        case "cancel":
        case "publish":
          return slotsOf(scene).has(i.slot) ? null : `no slot ${i.slot} is held by a reel on the map`;
      }
      return null;
    }
    case "swapAccept":
      return productionFault(scene, p.input.production, true) ?? coreFault(known, p.input.core);
    case "productionVerdict": {
      const f = productionFault(scene, p.input.production, true);
      if (f !== null) return f;
      return productionOf(scene, p.input.production)?.nodes.some((n) => n.id === p.input.node) === true ? null : `no node ${p.input.node} in production ${p.input.production}`;
    }
  }
}

/** Why a view op's ids do not resolve, or null. A view op moves the person's view only, so a foreign production is
 *  fine to look at. */
export function viewFault(scene: Scene, v: ViewOp, known: Known): string | null {
  switch (v.op) {
    case "locate":
      return placeFault(scene, v.place);
    case "surface": {
      if (v.surface === "street" && v.production === undefined) return "a street surface names its production";
      if (v.surface === "timeline" && v.place?.type !== "item") return "a timeline surface names its pipeline (an item place)";
      const pf = v.place === undefined ? null : placeFault(scene, v.place);
      return pf ?? (v.production === undefined ? null : productionFault(scene, v.production, false));
    }
    case "node": {
      const f = productionFault(scene, v.production, false);
      if (f !== null || v.node === undefined) return f;
      return productionOf(scene, v.production)?.nodes.some((n) => n.id === v.node) === true ? null : `no node ${v.node} in production ${v.production}`;
    }
    case "swap-preview":
      return productionFault(scene, v.production, false) ?? coreFault(known, v.core);
    default:
      return null;
  }
}
