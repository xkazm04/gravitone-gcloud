// What every drill look is handed: the basin, its lanes, the focused lane and its pipelines, the open pipeline.
import type { Basin, Item, River } from "../../scene/types.ts";
import type { Lane, Pipe } from "../model.ts";

export type LookProps = {
  readonly basin: Basin;
  readonly lanes: readonly Lane[];
  readonly lane: River | null;
  readonly pipes: readonly Pipe[] | null;
  readonly item: Item | null;
};
