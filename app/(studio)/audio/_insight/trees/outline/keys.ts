// THE OUTLINE'S KEYS, pure: one keydown on the tree-table, read against the focused row, becomes
// one act. ↑↓ walk rows, Home/End the ends; on a song → unfolds (or steps into it) and ← folds; on
// a track ←→ walk the three dimensions, ← past the first climbs to the song; 1-9 and 0 (ten) score
// the active dimension; Enter opens the track's card, Space plays it.
import { scoreOfKey } from "@gt/ui/components/audio/rubric.ts";

import type { Row } from "./rows.ts";

export type KeyAct =
  | { readonly kind: "focus"; readonly id: string }
  | { readonly kind: "fold"; readonly song: string; readonly open: boolean }
  | { readonly kind: "dim"; readonly dim: number }
  | { readonly kind: "score"; readonly value: number }
  | { readonly kind: "card" }
  | { readonly kind: "play" }
  | null;

export function keyAct(key: string, rows: readonly Row[], at: number, dim: number, dims: number): KeyAct {
  const row = rows[at];
  if (row === undefined) return rows[0] === undefined ? null : { kind: "focus", id: rows[0].id };
  const to = (i: number): KeyAct => {
    const r = rows[Math.max(0, Math.min(rows.length - 1, i))];
    return r === undefined ? null : { kind: "focus", id: r.id };
  };
  switch (key) {
    case "ArrowDown":
      return to(at + 1);
    case "ArrowUp":
      return to(at - 1);
    case "Home":
      return to(0);
    case "End":
      return to(rows.length - 1);
  }
  if (row.kind === "song") {
    if (key === "ArrowRight") return row.open ? to(at + 1) : { kind: "fold", song: row.song.song.id, open: true };
    if (key === "ArrowLeft" && row.open) return { kind: "fold", song: row.song.song.id, open: false };
    if (key === "Enter" || key === " ") return { kind: "fold", song: row.song.song.id, open: !row.open };
    return null;
  }
  if (key === "ArrowRight") return { kind: "dim", dim: Math.min(dims - 1, dim + 1) };
  if (key === "ArrowLeft") {
    if (dim > 0) return { kind: "dim", dim: dim - 1 };
    const up = rows.findIndex((r) => r.kind === "song" && r.song.song.id === row.song.song.id);
    return to(up);
  }
  if (key === "Enter") return { kind: "card" };
  if (key === " ") return { kind: "play" };
  const v = scoreOfKey(key);
  return v === null ? null : { kind: "score", value: v };
}
