// TALLIES FROM THE SCENE - the numbers a tally piece shows, computed from the live scene (spark canvas-agent). An
// agent names a metric; it never writes a figure (registry prompt-safety: a number the model typed is a number nobody
// measured). Pure: scene types only, so the column may recount in the browser by the same function.
import { itemsUnder } from "../_canvas/scene/scopes.ts";
import type { Item, Scene, Scope } from "../_canvas/scene/types.ts";
import { BLOCK, BLOCK_KINDS, ITEM_STATES } from "../_canvas/tables.ts";
import type { TallyMetric, TallyRow } from "./kinds.ts";

/** The newest nights a kept-by-night tally shows: a table, not the whole history. */
export const TALLY_NIGHTS_MAX = 30;

/** Count by state, in the states' table order, zeros left out. */
function byState(items: readonly Item[]): TallyRow["cells"] {
  const n = new Map<string, number>();
  for (const it of items) n.set(it.state, (n.get(it.state) ?? 0) + 1);
  return ITEM_STATES.filter((s) => (n.get(s) ?? 0) > 0).map((s) => ({ key: s, n: n.get(s) ?? 0 }));
}

function groupBy(items: readonly Item[], key: (it: Item) => string | null): Map<string, Item[]> {
  const out = new Map<string, Item[]>();
  for (const it of items) {
    const k = key(it);
    if (k === null) continue;
    const at = out.get(k);
    if (at === undefined) out.set(k, [it]);
    else at.push(it);
  }
  return out;
}

export function tallyRows(scene: Scene, metric: TallyMetric, scope?: Scope): TallyRow[] {
  const items = itemsUnder(scene, scope ?? null);
  switch (metric) {
    case "state-by-channel": {
      // A channel's work is what flows in its river; work on no channel's river is not a channel's.
      const g = groupBy(items, (it) => it.river.chan?.id ?? null);
      return scene.channels.filter((c) => g.has(c.id)).map((c) => ({ label: `${c.id} · ${c.name}`, cells: byState(g.get(c.id) ?? []) }));
    }
    case "state-by-basin": {
      const g = groupBy(items, (it) => it.river.basin);
      return scene.basins.filter((b) => g.has(b.key)).map((b) => ({ label: b.name, cells: byState(g.get(b.key) ?? []) }));
    }
    case "blockers-by-kind": {
      const n = new Map<string, number>();
      for (const it of items) if (it.block !== null) n.set(it.block, (n.get(it.block) ?? 0) + 1);
      return BLOCK_KINDS.map((k) => ({ label: BLOCK[k].name, cells: [{ key: k, n: n.get(k) ?? 0 }] }));
    }
    case "kept-by-night": {
      // A night is a graph node's day; an outline lot (no node) was made by no night.
      const g = groupBy(items, (it) => (it.node === null ? null : it.at.slice(0, 10)));
      return [...g.keys()]
        .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
        .slice(0, TALLY_NIGHTS_MAX)
        .map((night) => {
          const its = g.get(night) ?? [];
          return { label: night, cells: [{ key: "kept", n: its.filter((it) => it.state === "kept").length }, { key: "items", n: its.length }] };
        });
    }
  }
}
