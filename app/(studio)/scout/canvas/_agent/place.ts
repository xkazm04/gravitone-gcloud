// PLACES BY KEY - the one spelling of a map place as a PlaceRef and back (spark canvas-agent). The agent door
// resolves every id a turn names through `resolvePlace` against the LIVE scene (registry prompt-safety
// model-output-as-untrusted: no identifier is acted on until it resolves); the column's chips and the view ops
// resolve through the same function in the browser. Pure: scene types only.
//
// Keys: basin `<family>`, province and bundle `<family>/<province>`, river and port `<river key>`, town
// `<river key>@<station index>`, item `<graph node id>`, ship `<episode id>`.
import type { Scene, Scope } from "../_canvas/scene/types.ts";
import type { PlaceRef } from "./kinds.ts";

/** A scope's key, or null for the whole studio (it has no key). */
export function placeKey(scope: Scope): PlaceRef | null {
  switch (scope.type) {
    case "all":
      return null;
    case "basin":
      return { type: "basin", id: scope.ref.key };
    case "prov":
      return { type: "prov", id: `${scope.ref.basin.key}/${scope.ref.key}` };
    case "bundle":
      return { type: "bundle", id: `${scope.ref.prov.basin.key}/${scope.ref.prov.key}` };
    case "river":
      return { type: "river", id: scope.ref.key };
    case "town":
      return { type: "town", id: `${scope.ref.river.key}@${scope.ref.si}` };
    case "port":
      return { type: "port", id: scope.ref.river.key };
    case "item":
      return { type: "item", id: scope.ref.id };
    case "ship":
      return { type: "ship", id: scope.ref.ep.id };
  }
}

const provOf = (scene: Scene, id: string) => {
  const [fam, key] = id.split("/");
  return scene.basins.find((b) => b.key === fam)?.provs.find((p) => p.key === key);
};

/** The scope a ref names in this scene, or null when it names nothing here. */
export function resolvePlace(scene: Scene, ref: PlaceRef): Scope | null {
  switch (ref.type) {
    case "basin": {
      const b = scene.basins.find((x) => x.key === ref.id);
      return b === undefined ? null : { type: "basin", ref: b };
    }
    case "prov": {
      const p = provOf(scene, ref.id);
      return p === undefined ? null : { type: "prov", ref: p };
    }
    case "bundle": {
      const b = provOf(scene, ref.id)?.bundle;
      return b === undefined || b === null ? null : { type: "bundle", ref: b };
    }
    case "river": {
      const r = scene.riverBy.get(ref.id);
      return r === undefined ? null : { type: "river", ref: r };
    }
    case "town": {
      const at = ref.id.lastIndexOf("@");
      if (at < 0) return null;
      const si = Number(ref.id.slice(at + 1));
      const t = scene.riverBy.get(ref.id.slice(0, at))?.towns.find((x) => x.si === si);
      return t === undefined ? null : { type: "town", ref: t };
    }
    case "port": {
      const p = scene.ports.find((x) => x.river.key === ref.id);
      return p === undefined ? null : { type: "port", ref: p };
    }
    case "item": {
      const it = scene.itemBy.get(ref.id);
      return it === undefined ? null : { type: "item", ref: it };
    }
    case "ship": {
      for (const p of scene.ports) {
        const s = p.ships.find((x) => x.ep.id === ref.id);
        if (s !== undefined) return { type: "ship", ref: s };
      }
      return null;
    }
  }
}
