"use client";

// THE OUTLINE'S BAR - sort, filter, fold all, and the library's size in counts.
import { Field } from "@gt/ui/components/field/Field.tsx";
import { Hint } from "@gt/ui/components/hint/Hint.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";

import type { SortBy } from "./rows.ts";
import s from "./outline.module.css";

const SORTS = [
  { value: "rating", label: "rating" },
  { value: "unscored", label: "unscored first" },
  { value: "recent", label: "recent" },
] as const;

export type OutlineBarProps = {
  readonly sort: SortBy;
  readonly onSort: (v: SortBy) => void;
  readonly q: string;
  readonly onQ: (v: string) => void;
  readonly allOpen: boolean;
  readonly onAll: (open: boolean) => void;
  readonly songs: number;
  readonly tracks: number;
  readonly scored: number;
};

export function OutlineBar(p: OutlineBarProps) {
  return (
    <div className={s.toolbar}>
      <Seg label="sort" options={SORTS} value={p.sort} onChange={p.onSort} />
      <span className={s.filter}>
        <Field label="filter songs" type="search" value={p.q} placeholder="filter" autoComplete="off" onChange={p.onQ} />
      </span>
      <Toggle label="unfold all" on={p.allOpen} onToggle={p.onAll} />
      <span className={s.barTallies}>
        <Tally value={p.songs} label="songs" />
        <Tally value={p.tracks} label="tracks" />
        <Tally value={p.scored} of={p.tracks} label="scored" />
        <Hint name="outline keys" text="↑↓ rows · ←→ fold, dimension · 1-0 score · Enter card" />
      </span>
    </div>
  );
}
