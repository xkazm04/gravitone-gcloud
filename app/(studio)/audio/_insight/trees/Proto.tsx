"use client";

// TODO(prototype, 2026-11-23): consolidate the Rubric switcher (spark rubric-song-trees) - this
// file is the prototype round's tab strip and never ships: the winner replaces RubricDesk, the
// losers and this file are deleted in the consolidation commit.
//
// Baseline is today's pile (./../Rubric.tsx); A/B/C draw the same song-tree state (./useTrees.ts)
// over a seeded fixture (./fixture.ts) that borrows the served takes' audio. `?look=lanes|map|outline`
// opens a direction directly (for captures).
import { useSearchParams } from "next/navigation";
import { useMemo, useState, type ComponentProps } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";

import { RubricDesk } from "../Rubric.tsx";
import { songTreeFixture } from "./fixture.ts";
import { TreesLanes } from "./TreesLanes.tsx";
import { TreesMap } from "./TreesMap.tsx";
import { TreesOutline } from "./TreesOutline.tsx";
import { useTrees } from "./useTrees.ts";
import s from "./proto.module.css";

const LOOKS = [
  { id: "baseline", label: "Baseline" },
  { id: "lanes", label: "A Swimlanes" },
  { id: "map", label: "B Map" },
  { id: "outline", label: "C Outline" },
] as const;
type Look = (typeof LOOKS)[number]["id"];

export function RubricProto(p: ComponentProps<typeof RubricDesk>) {
  const q = useSearchParams().get("look");
  const [look, setLook] = useState<Look>(LOOKS.some((l) => l.id === q) ? (q as Look) : "baseline");
  const pool = useMemo(() => (p.view.takes.ok ? p.view.takes.value.flatMap((t) => (t.src === null ? [] : [t.src])) : []), [p.view.takes]);
  const view = useMemo(() => songTreeFixture(pool), [pool]);
  const trees = useTrees(view);
  const trackOf = (key: string) => view.tracks[key];
  return (
    <div className={s.proto}>
      <div className={s.strip} role="group" aria-label="prototype look">
        {LOOKS.map((l) => (
          <Button key={l.id} label={l.label} size="sm" tone={look === l.id ? "cyan" : "neutral"} solid={look === l.id} onPress={() => setLook(l.id)} />
        ))}
      </div>
      {look === "baseline" && <RubricDesk {...p} />}
      {look === "lanes" && <TreesLanes trees={trees} trackOf={trackOf} />}
      {look === "map" && <TreesMap trees={trees} trackOf={trackOf} />}
      {look === "outline" && <TreesOutline trees={trees} trackOf={trackOf} />}
    </div>
  );
}
