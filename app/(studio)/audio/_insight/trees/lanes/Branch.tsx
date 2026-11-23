"use client";

// A FAMILY TREE ON ITS SIDE - one node and the branches it grew, drawn left to right. The parent
// sits on the top line of its own subtree and its first child (the better branch, ../place.ts)
// stays on that same line, so the lane's top row is the song's best line; every other child
// hangs below on an elbow. The edge carries HOW in its hue and a three-letter tag; a link the
// person made (not one the store held) is dashed.
import { cx } from "@gt/ui/components/cx.ts";

import type { PlacedNode } from "../view.ts";
import { HOW_TAG, type Level } from "./read.ts";
import { NodeCard } from "./NodeCard.tsx";
import { Tile } from "./Tile.tsx";
import s from "./lanes.module.css";

export function Branch({ song, node, level }: { readonly song: string; readonly node: PlacedNode; readonly level: Level }) {
  return (
    <div className={s.branch}>
      <div className={s.self}>{level === "open" ? <NodeCard song={song} node={node} /> : <Tile song={song} node={node} />}</div>
      {node.children.length > 0 && (
        <ul className={s.kids}>
          {node.children.map((c) => {
            const how = c.how === "root" ? "version" : c.how;
            return (
              <li key={c.track.key} className={cx(s.kid, s[how], c.by === "manual" && s.manual)}>
                <span className={s.edgeTag} aria-hidden="true">
                  {HOW_TAG[how]}
                </span>
                <Branch song={song} node={c} level={level} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
