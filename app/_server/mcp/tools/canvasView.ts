import { err, ok, type Result } from "@gt/domain/errors";
import type { CoreRef, Production } from "@gt/domain/productionGraph";

import type { CanvasView, ScoutNote } from "../../../(studio)/scout/canvas/_port/contract.ts";
import type { ServerCanvas } from "../../../(studio)/scout/canvas/_port/port.ts";
import { buildScene } from "../../../(studio)/scout/canvas/_canvas/scene/index.ts";
import { blockPoints, itemsUnder } from "../../../(studio)/scout/canvas/_canvas/scene/scopes.ts";
import type { Item, Scene } from "../../../(studio)/scout/canvas/_canvas/scene/types.ts";
import type { PlaceRef } from "../../../(studio)/scout/canvas/_agent/kinds.ts";
import { placeKey, resolvePlace } from "../../../(studio)/scout/canvas/_agent/place.ts";
import type { McpDeps, Obj } from "../op.ts";

// THE CANVAS, PROJECTED SMALL FOR AN AGENT (spark canvas-agent): the same scene the screen draws (buildScene over the
// side's one CanvasView), cut to what a turn can name - every row carries the PlaceRef a turn would use for it, so
// an agent never has to spell a key. Items are listed for ONE place at a time, paged: the studio holds ~1,240 and
// an answer of all of them is a context the agent cannot use (registry tool-result-economy).

export const ITEMS_DEFAULT = 50;
export const ITEMS_MAX = 200;
const BLOCK_POINTS_MAX = 60;

/** The side the canvas ops read: the door's (a test hands in the fixture), else the port loaded on first ask. */
export async function canvasSide(deps: McpDeps): Promise<ServerCanvas> {
  if (deps.canvas !== undefined) return deps.canvas();
  return (await import("../../../(studio)/scout/canvas/_port/port.ts")).serverCanvas();
}

export type Loaded = {
  readonly view: CanvasView;
  readonly scene: Scene;
  readonly productions: readonly Production[];
  readonly cores?: readonly CoreRef[];
  /** A read the side refused that the scene was built without, in its words. */
  readonly notes: readonly string[];
};

/** The view, the productions and the cores, and the scene built from them as the page builds it. */
export async function loadCanvas(side: ServerCanvas): Promise<Result<Loaded>> {
  const [view, ps, cs] = await Promise.all([side.view(), side.productions(), side.cores()]);
  if (!view.ok) return err(view.error.code, `scout canvas: ${view.error.message}`);
  const productions = ps.ok ? ps.value.productions : [];
  const notes = [...(ps.ok ? [] : [`productions: ${ps.error.message}`]), ...(cs.ok ? [] : [`cores: ${cs.error.message}`])];
  return ok({ view: view.value, scene: buildScene(view.value, productions), productions, ...(cs.ok ? { cores: cs.value.cores } : {}), notes });
}

const blocksOf = (b: { readonly verdict: number; readonly seeds: number; readonly audio: number; readonly slot: number; readonly n: number }) => ({ verdict: b.verdict, seeds: b.seeds, audio: b.audio, slot: b.slot, n: b.n });

/** Where a note's anchor stands as a PlaceRef, or null when the anchor is gone from the map. */
function notePlace(scene: Scene, n: Pick<ScoutNote, "kind" | "key">): PlaceRef | null {
  const ref: PlaceRef | null = (() => {
    switch (n.kind) {
      case "basin":
        return { type: "basin", id: n.key };
      case "audience":
      case "channels":
        return { type: "prov", id: n.key };
      case "genre":
      case "nights":
        return { type: "river", id: n.key };
      case "channel": {
        const r = scene.rivers.find((x) => x.chan?.id === n.key);
        return r === undefined ? null : { type: "river", id: r.key };
      }
      case "stage":
        return { type: "town", id: n.key };
      case "node":
        return { type: "item", id: n.key };
    }
  })();
  return ref !== null && resolvePlace(scene, ref) !== null ? ref : null;
}

function itemRow(it: Item): Obj {
  return {
    place: { type: "item", id: it.id },
    label: it.label,
    state: it.state,
    si: it.si,
    at: it.at,
    river: { type: "river", id: it.river.key },
    ...(it.node === null ? { outline: true } : { kind: it.node.kind, packet: it.node.packet }),
    ...(it.block === null ? {} : { block: it.block }),
    ...(it.chanId === null ? {} : { channel: it.chanId }),
    ...(it.media === null ? {} : { media: it.media.files.length }),
    ...(it.audio === null ? {} : { step: it.audio.step, ...(it.audio.slot === null ? {} : { slot: it.audio.slot.id }) }),
  };
}

export type ViewArgs = { readonly place?: PlaceRef | undefined; readonly limit?: number | undefined; readonly cursor?: number | undefined };

/** The projection canvas_view answers. A `place` that names nothing here is an error the agent can act on. */
export function projectCanvas(l: Loaded, a: ViewArgs): Result<Obj> {
  const { scene, view } = l;
  const basins = scene.basins.map((b) => ({ place: { type: "basin", id: b.key }, name: b.name, live: b.live, open: b.open, pending: b.pending, failed: b.failed, kept: b.kept, outputs: b.outputs, blocks: blocksOf(b.blocks) }));
  const provinces = scene.basins.flatMap((b) =>
    b.provs.map((p) => ({ place: { type: "prov", id: `${b.key}/${p.key}` }, name: p.name, basin: b.key, rivers: p.rivers.length, blocks: blocksOf(p.blocks), ...(p.bundle === null ? {} : { bundle: { type: "bundle", id: `${b.key}/${p.key}` } }) })),
  );
  const rivers = scene.rivers.map((r) => ({
    place: { type: "river", id: r.key },
    name: r.name,
    basin: r.basin,
    prov: r.prov,
    ...(r.group === null ? {} : { group: r.group }),
    ...(r.chan === null ? {} : { channel: r.chan.id, ...(r.chan.port === null ? {} : { port: { type: "port", id: r.key } }) }),
    ...(r.prod === null ? {} : { production: r.prod.id }),
    ...(r.paused ? { paused: true } : {}),
    items: r.items.length,
    live: r.live, open: r.open, pending: r.pending, failed: r.failed, kept: r.kept, rejected: r.rejected,
    reach: r.reach,
    ...(r.rank > 0 ? { rank: r.rank } : {}),
    blocks: blocksOf(r.blocks),
  }));
  const points = blockPoints(scene);
  const blockers = { total: blocksOf(scene.total), points: points.slice(0, BLOCK_POINTS_MAX).map((p) => ({ kind: p.kind, n: p.n, place: placeKey(p.scope) })), ...(points.length > BLOCK_POINTS_MAX ? { more: points.length - BLOCK_POINTS_MAX } : {}) };
  const notes = view.notes.map((n) => {
    const place = notePlace(scene, n);
    return { id: n.id, kind: n.kind, key: n.key, name: n.name, text: n.text, stance: n.stance, at: n.at, ...(place === null ? { gone: true } : { place }) };
  });
  const out: Record<string, unknown> = {
    latest: scene.latest,
    today: view.today,
    basins, provinces, rivers, blockers,
    open: view.graph.open,
    notes,
    goal: view.goal,
    ...(view.split === undefined ? {} : { split: view.split }),
    caps: view.caps,
    refusals: view.refusals,
    productions: l.productions.map((p) => {
      const r = scene.rivers.find((x) => x.prod?.id === p.id);
      return { id: p.id, name: p.title, core: p.cast.id, ...(r === undefined ? {} : { place: { type: "river", id: r.key } }), ...(p.readOnly === true ? { readOnly: true } : {}) };
    }),
    ...(l.cores === undefined ? {} : { cores: l.cores.map((c) => ({ id: c.id, name: c.name })) }),
    ...(l.notes.length === 0 ? {} : { readNotes: l.notes }),
  };
  if (view.caps.audio) {
    out["audio"] = scene.reels.map((it) => ({ place: { type: "item", id: it.id }, step: it.audio?.step ?? 0, ...(it.audio?.decision == null ? {} : { decision: it.audio.decision }), ...(it.audio?.channel == null ? {} : { channel: it.audio.channel }) }));
    out["slots"] = view.slots.map((s) => ({ ...s, place: { type: "item", id: s.node } }));
  }
  if (a.place !== undefined) {
    const sc = resolvePlace(scene, a.place);
    if (sc === null) return err("not-found", `gt_canvas view: no ${a.place.type} ${a.place.id} on the map; use a place this answer lists`);
    const all = itemsUnder(scene, sc);
    const from = a.cursor ?? 0;
    const page = all.slice(from, from + (a.limit ?? ITEMS_DEFAULT));
    out["items"] = { place: a.place, total: all.length, rows: page.map(itemRow), ...(from + page.length < all.length ? { cursor: from + page.length } : {}) };
  }
  return ok(out);
}
