// THE MIX LANE'S ARITHMETIC (spark audio-control WP3), pure so every state is tested without a DOM: the ruler's length,
// the values in numbers (`+120 ms`, `-3.0 dB`, `L 0.3`), the patches a control writes (merged while the write waits on its
// debounce), the plan as it will read once a patch lands (the optimistic view), and which state the lane is in.
//
// A patch names a clip by its identity as the wire requires it (a line: kind + roleId; an effect: kind + takeId + its
// stored start), then only the keys that moved. A key set to a value returns from `reset`, and the other way round, so
// the merged patch says what the operator did last about each key.

import type { ProductionCut, ProductionTake } from "@gt/domain/production";
import type { MixBus, MixClip, MixPatch, MixPlan, MixPlanClip, MixPreset } from "@gt/domain/production.mix";

export type ClipKey = "offsetMs" | "gainDb" | "pan" | "mute" | "preset";
export type BusKey = "duck" | "bedDb" | "loudness";
type ClipValues = { readonly offsetMs?: number; readonly gainDb?: number; readonly pan?: number; readonly mute?: boolean; readonly preset?: MixPreset };

/** The lane's rows in the registry's order: picture, voice, sfx, music. */
export const voiceRows = (plan: MixPlan): readonly MixPlanClip[] => plan.clips.filter((c) => c.kind === "line");
export const sfxRows = (plan: MixPlan): readonly MixPlanClip[] => plan.clips.filter((c) => c.kind === "sfx");

/** A take of the picture strip (no assembled picture yet): where it lands, when its length is known. */
export type StripBlock = { readonly takeId: string; readonly startS?: number; readonly durS?: number };

/** The takes the next cut lays, in cut order: the cut's own when one exists, else the given choice. */
export function takeStrip(takes: readonly ProductionTake[], cut: ProductionCut | undefined, chosen: readonly string[]): readonly StripBlock[] {
  const order = cut?.takes ?? chosen;
  let at: number | undefined = 0;
  return order.map((takeId) => {
    const d = takes.find((t) => t.id === takeId)?.durationS;
    const block: StripBlock = at === undefined || d === undefined ? { takeId } : { takeId, startS: at, durS: d };
    at = at === undefined || d === undefined ? undefined : at + d;
    return block;
  });
}

/** The ruler's span in seconds: the picture, the strip, every clip's end; never under a second. */
export function rulerLength(plan: MixPlan, strip: readonly StripBlock[]): number {
  const ends = [plan.picture?.durationS ?? 0, ...strip.map((b) => (b.startS ?? 0) + (b.durS ?? 0)), ...plan.clips.map((c) => c.startS + c.durS)];
  return Math.max(1, ...ends.filter((n) => Number.isFinite(n)));
}

/** A second's share of the ruler, 0..100 (a block's left and width). */
export const pct = (s: number, len: number): number => (len > 0 ? Math.max(0, Math.min(100, (s / len) * 100)) : 0);

const signed = (n: number, digits: number): string => (n > 0 ? `+${n.toFixed(digits)}` : n < 0 ? `−${Math.abs(n).toFixed(digits)}` : (0).toFixed(digits));
export const msText = (ms: number): string => `${signed(Math.round(ms), 0)} ms`;
export const dbText = (db: number): string => `${signed(Math.round(db * 10) / 10, 1)} dB`;
export const panText = (p: number): string => (Math.abs(p) < 0.05 ? "C" : `${p < 0 ? "L" : "R"} ${Math.abs(p).toFixed(1)}`);
export const secText = (s: number): string => `${Math.max(0, s).toFixed(1)} s`;

/** A clip's identity as a patch must carry it, from the stored record when it has one. */
export function clipIdentity(plan: MixPlan, id: string): MixClip | undefined {
  const stored = plan.mix?.clips.find((c) => c.id === id);
  if (stored?.kind === "line") return { id, kind: "line", ...(stored.roleId === undefined ? {} : { roleId: stored.roleId }) };
  if (stored?.kind === "sfx") return { id, kind: "sfx", ...(stored.takeId === undefined ? {} : { takeId: stored.takeId }), ...(stored.startS === undefined ? {} : { startS: stored.startS }) };
  if (id.startsWith("line:")) return { id, kind: "line", roleId: id.slice("line:".length) };
  return undefined;
}

/** Was this key written (an override), or is it automatic. */
export const overridden = (plan: MixPlan, id: string, key: ClipKey): boolean => plan.mix?.clips.find((c) => c.id === id)?.[key] !== undefined;
export const busOverridden = (plan: MixPlan, key: BusKey): boolean => plan.mix?.bus[key] !== undefined;

const without = <T extends object>(o: T, keys: readonly string[]): T => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k))) as T;

/** Two patches as one, `b` the later: what the operator did last about each key wins. */
export function mergePatch(a: MixPatch, b: MixPatch): MixPatch {
  const removed = new Set([...(a.remove ?? []), ...(b.remove ?? [])]);
  const clips = new Map<string, MixClip>();
  const resets = new Map<string, Set<ClipKey>>();
  for (const c of a.clips ?? []) clips.set(c.id, c);
  for (const r of a.reset ?? []) resets.set(r.id, new Set(r.keys));
  for (const c of b.clips ?? []) {
    const keys = Object.keys(c).filter((k) => k !== "id" && k !== "kind");
    clips.set(c.id, { ...clips.get(c.id), ...c });
    const r = resets.get(c.id);
    for (const k of keys) r?.delete(k as ClipKey);
  }
  for (const r of b.reset ?? []) {
    const have = resets.get(r.id) ?? new Set<ClipKey>();
    for (const k of r.keys) have.add(k);
    resets.set(r.id, have);
    const c = clips.get(r.id);
    if (c !== undefined) clips.set(r.id, without(c, r.keys));
  }
  for (const id of b.remove ?? []) {
    clips.delete(id);
    resets.delete(id);
  }
  // A clip re-placed after its removal (b names it) is no longer removed.
  for (const c of b.clips ?? []) removed.delete(c.id);
  const busA = a.bus ?? {};
  const resetBus = new Set([...(a.resetBus ?? [])]);
  const bus: Record<string, unknown> = { ...busA };
  for (const [k, v] of Object.entries(b.bus ?? {})) {
    bus[k] = v;
    resetBus.delete(k as BusKey);
  }
  for (const k of b.resetBus ?? []) {
    delete bus[k];
    resetBus.add(k);
  }
  const clipList = [...clips.values()].filter((c) => !removed.has(c.id));
  const resetList = [...resets.entries()].filter(([id, keys]) => keys.size > 0 && !removed.has(id)).map(([id, keys]) => ({ id, keys: [...keys] }));
  return {
    ...(clipList.length === 0 ? {} : { clips: clipList }),
    ...(resetList.length === 0 ? {} : { reset: resetList }),
    ...(removed.size === 0 ? {} : { remove: [...removed] }),
    ...(Object.keys(bus).length === 0 ? {} : { bus: bus as MixBus }),
    ...(resetBus.size === 0 ? {} : { resetBus: [...resetBus] }),
  };
}

export const isEmptyPatch = (p: MixPatch): boolean => Object.keys(p).length === 0;

/** The patch one control writes: a key set on a clip. */
export function setClip(plan: MixPlan, id: string, values: ClipValues): MixPatch | undefined {
  const base = clipIdentity(plan, id);
  return base === undefined ? undefined : { clips: [{ ...base, ...values }] };
}

export const resetClip = (id: string, keys: readonly ClipKey[]): MixPatch => ({ reset: [{ id, keys: [...keys] }] });

/** The automatic value of a key (the plan's value once no override stands). */
function autoOf(c: MixPlanClip, key: ClipKey): number | boolean | MixPreset {
  if (key === "preset") return c.kind === "line" ? "scene" : "natural";
  if (key === "mute") return false;
  return 0;
}

/** The plan as it reads once `patch` lands: the lane draws this while the write is in flight. Automatic bus values are
 *  the server's to say, so a reset bus key keeps its last value until the answer. */
export function applyPatch(plan: MixPlan, patch: MixPatch): MixPlan {
  const removed = new Set(patch.remove ?? []);
  const sets = new Map((patch.clips ?? []).map((c) => [c.id, c]));
  const resets = new Map((patch.reset ?? []).map((r) => [r.id, r.keys]));
  const clips = plan.clips
    .filter((c) => !removed.has(c.id))
    .map((c) => {
      let next: MixPlanClip = c;
      for (const k of resets.get(c.id) ?? []) next = withKey(next, k, autoOf(c, k));
      const set = sets.get(c.id);
      if (set !== undefined) for (const k of ["offsetMs", "gainDb", "pan", "mute", "preset"] as const) if (set[k] !== undefined) next = withKey(next, k, set[k]);
      return next;
    });
  const stored = plan.mix?.clips ?? [];
  const storedNext = stored
    .filter((c) => !removed.has(c.id))
    .map((c) => {
      const r = resets.get(c.id);
      return { ...(r === undefined ? c : without(c, r)), ...sets.get(c.id) };
    });
  for (const c of patch.clips ?? []) if (!stored.some((x) => x.id === c.id)) storedNext.push(c);
  const busSet = patch.bus ?? {};
  const bus = { ...plan.bus, ...busSet };
  const storedBus = { ...without(plan.mix?.bus ?? {}, patch.resetBus ?? []), ...busSet };
  const mix = { clips: storedNext, bus: storedBus, updatedAt: plan.mix?.updatedAt ?? "", updatedBy: plan.mix?.updatedBy ?? "" };
  return { ...plan, clips, bus, mix };
}

function withKey(c: MixPlanClip, key: ClipKey, v: number | boolean | MixPreset): MixPlanClip {
  if (key === "offsetMs") return { ...c, offsetMs: v as number, startS: c.startS + ((v as number) - c.offsetMs) / 1000 };
  return { ...c, [key]: v };
}

/** Where the lane stands, from the production's cut and stage. */
export type LaneMode = {
  /** No write lands: the cut is assembling, or the stage takes no mix. */
  readonly readOnly: boolean;
  /** The Render mix control: absent before any cut, refused with the door's sentence, or open. */
  readonly render: { readonly kind: "hidden" } | { readonly kind: "refused"; readonly why: string } | { readonly kind: "open" };
};

export function laneMode(stage: string, cut: ProductionCut | undefined, plan: MixPlan): LaneMode {
  const readOnly = cut?.state === "assembling" || (stage !== "cutting" && stage !== "audio");
  const render: LaneMode["render"] = cut === undefined ? { kind: "hidden" } : plan.remixRefusal !== undefined ? { kind: "refused", why: plan.remixRefusal } : plan.picture === undefined ? { kind: "hidden" } : { kind: "open" };
  return { readOnly, render };
}
