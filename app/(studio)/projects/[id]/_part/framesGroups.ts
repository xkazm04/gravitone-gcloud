import "server-only";

import { err, ok, type Result } from "@gt/domain/errors";
import type { PartGroup } from "@gt/domain/partView";

import type { FramesRec, UnitRec } from "./fixtureFrames.ts";
import { same } from "./trailDiff.ts";

// A FRAMES LANDING, GROUPED (tiger L2): what a job's landing changed in a Frames record, as
// indivisible groups keyed by the stored unit and layer ids - one plate (its pixels, model,
// subject and rejection together, with the unit's alternatives: a plate's bytes and provenance
// never split), or one whole layer (an element or a text, present or absent). Pure over two states;
// both sides call it, the fixture over its working record's log and the real side over the
// kernel's records as they stood (recordsAt).
//
// A RESTORE IS THREE-WAY, per group: the value before the landing, the value it left, and the
// value now. A group that still holds what the landing left is restorable; one that holds the
// before already is restored; any other moved, and is refused with the later writer named, while
// the landing's other groups stay restorable (registry versioning-snapshots restore-semantics:
// partial restore is an explicit compose - its op's label names the groups and the row it came from).

/** The parts of a Frames record a group reads: its units and their alternatives. */
export type Snap = { readonly units: readonly UnitRec[]; readonly alts: FramesRec["alts"] };

type Layer = { readonly id: string };
type LayerKind = "element" | "text";
const listOf = (u: UnitRec, k: LayerKind): readonly Layer[] => (k === "element" ? u.elements : u.texts) as readonly Layer[];

const plateId = (unit: string): string => `plate:${unit}`;
const layerId = (unit: string, k: LayerKind, id: string): string => `layer:${unit}:${k}:${id}`;

function parse(id: string): { readonly kind: "plate"; readonly unit: string } | { readonly kind: "layer"; readonly unit: string; readonly layer: LayerKind; readonly id: string } | null {
  const plate = /^plate:(.+)$/.exec(id);
  if (plate?.[1] !== undefined) return { kind: "plate", unit: plate[1] };
  const layer = /^layer:(.+):(element|text):([^:]+)$/.exec(id);
  if (layer?.[1] === undefined || layer[3] === undefined) return null;
  return { kind: "layer", unit: layer[1], layer: layer[2] === "text" ? "text" : "element", id: layer[3] };
}

/** A group's value in a state: undefined when its unit or layer is absent. */
export function valueOf(s: Snap, id: string): unknown {
  const g = parse(id);
  const u = g === null ? undefined : s.units.find((x) => x.id === g.unit);
  if (g === null || u === undefined) return undefined;
  if (g.kind === "plate") return { plate: u.plate, alts: s.alts[u.id] ?? null };
  return listOf(u, g.layer).find((l) => l.id === g.id);
}


/** The groups a landing changed, in unit order: its plate first, then each layer. */
export function groupIds(before: Snap, after: Snap): string[] {
  const out: string[] = [];
  for (const u of after.units) {
    const was = before.units.find((x) => x.id === u.id);
    if (!same(valueOf(before, plateId(u.id)), valueOf(after, plateId(u.id)))) out.push(plateId(u.id));
    for (const k of ["element", "text"] as const) {
      const ids = [...new Set([...(was === undefined ? [] : listOf(was, k)), ...listOf(u, k)].map((l) => l.id))];
      for (const id of ids) if (!same(valueOf(before, layerId(u.id, k, id)), valueOf(after, layerId(u.id, k, id)))) out.push(layerId(u.id, k, id));
    }
  }
  return out;
}

/** Each later write as a state after it, oldest first, with who made it as the trail names them. */
export type Later = { readonly who: string; readonly snap: Snap };

/** The groups with their state now; `moved` names the newest later writer that changed the group. */
export function groupsOf(before: Snap, after: Snap, current: Snap, later: readonly Later[]): PartGroup[] {
  return groupIds(before, after).map((id) => {
    const g = parse(id);
    const base = { id, unitId: g?.unit ?? "", kind: g?.kind ?? "plate" } as const;
    const now = valueOf(current, id);
    if (same(now, valueOf(after, id))) return { ...base, state: "restorable" };
    if (same(now, valueOf(before, id))) return { ...base, state: "restored" };
    let prev = valueOf(after, id);
    let by: string | undefined;
    for (const l of later) {
      const v = valueOf(l.snap, id);
      if (!same(v, prev)) by = l.who;
      prev = v;
    }
    return { ...base, state: "moved", by: by ?? "a later write" };
  });
}

/** The current state with each named group put back to its value before the landing. Refused
 *  whole - nothing written - when a group is not the landing's or has moved since. */
export function restoreGroups(before: Snap, groups: readonly PartGroup[], current: Snap, ids: readonly string[], label: string): Result<Snap> {
  let units = [...current.units];
  const alts = { ...current.alts };
  for (const id of ids) {
    const g = groups.find((x) => x.id === id);
    if (g === undefined) return err("invalid", `${label}: ${id} is not a group it changed`);
    if (g.state !== "restorable") return err("conflict", g.state === "moved" ? `${label}: ${id} was rewritten by ${g.by ?? "a later write"} since` : `${label}: ${id} is already restored`);
    const p = parse(id);
    const was = before.units.find((x) => x.id === p?.unit);
    const at = units.findIndex((x) => x.id === p?.unit);
    const u = units[at];
    if (p === null || u === undefined) return err("conflict", `${label}: ${id} has no unit now`);
    if (p.kind === "plate") {
      units[at] = { ...u, plate: was?.plate ?? { ...u.plate, state: "empty" } };
      const a = before.alts[u.id];
      if (a === undefined) delete alts[u.id];
      else alts[u.id] = a;
      continue;
    }
    const old = was === undefined ? undefined : listOf(was, p.layer).find((l) => l.id === p.id);
    const list = listOf(u, p.layer).filter((l) => l.id !== p.id);
    if (old !== undefined) {
      const i = Math.min(was === undefined ? list.length : listOf(was, p.layer).indexOf(old), list.length);
      list.splice(i, 0, old);
    }
    units = units.map((x, i) => (i === at ? ({ ...x, ...(p.layer === "element" ? { elements: list } : { texts: list }) } as UnitRec) : x));
  }
  return ok({ units, alts });
}

/** The groups' names as a restore's label reads them: `plate u1, t2`. */
export const namesOf = (ids: readonly string[]): string => ids.map((id) => (id.startsWith("plate:") ? `plate ${id.slice(6)}` : id.slice(id.lastIndexOf(":") + 1))).join(", ");
