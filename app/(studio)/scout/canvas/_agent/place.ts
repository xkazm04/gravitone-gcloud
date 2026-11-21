// PLACES BY KEY - the one spelling of a map place as a PlaceRef and back (spark canvas-agent). The agent door
// resolves every id a turn names through `resolvePlace` against the LIVE scene (registry prompt-safety
// model-output-as-untrusted: no identifier is acted on until it resolves); the column's chips and the view ops
// resolve through the same function in the browser. Pure: scene types only.
import type { Scene, Scope } from "../_canvas/scene/types.ts";
import type { PlaceRef } from "./kinds.ts";

/** A scope's key, or null for the whole studio (it has no key). WP-1 implements. */
export function placeKey(_scope: Scope): PlaceRef | null {
  return null;
}

/** The scope a ref names in this scene, or null when it names nothing here. WP-1 implements. */
export function resolvePlace(_scene: Scene, _ref: PlaceRef): Scope | null {
  return null;
}
