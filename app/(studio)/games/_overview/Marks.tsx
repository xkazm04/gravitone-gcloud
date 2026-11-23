// THE OVERVIEW'S SMALL SHAPES, each drawn once for the three views: a game's stage pips, its endings by kind, its
// departments' counts, the face of a game with no picture yet (its concept's look in words), and a picture or the
// hatch that says where it is.
import { Plate, PlateMissing } from "@gt/ui/components/desk/Plate.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { PipRow } from "@gt/ui/components/piprow/PipRow.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import { ENDING_KINDS, GAME_STAGES, type EndingKind } from "@gt/domain/game";

import { stageIndex, type OverviewGame } from "./facts.ts";
import o from "./overview.module.css";

export function StagePips({ g }: { readonly g: Pick<OverviewGame, "stage"> }) {
  const at = stageIndex(g.stage);
  return <PipRow looks={GAME_STAGES.map((_, k) => (k < at || g.stage === "playable" ? "done" : k === at ? "awaiting" : "idle"))} label={`stage ${g.stage}, ${at + 1} of ${GAME_STAGES.length}`} />;
}

export function StageChip({ g }: { readonly g: Pick<OverviewGame, "stage" | "owner"> }) {
  return (
    <>
      <Chip label={g.stage} tone={g.stage === "playable" ? "emerald" : "cyan"} casing="lower" dot />
      {g.owner !== undefined && <Chip label="on" value={g.owner} tone="violet" casing="lower" name={`owned by ${g.owner}, read-only`} />}
    </>
  );
}

/** `◆ 4  ◆ 2  ◆ 1`: the endings by kind, each in its kind's colour; a game with none says so. */
export function EndingKinds({ endings }: { readonly endings: Readonly<Record<EndingKind, number>> }) {
  const total = ENDING_KINDS.reduce((a, k) => a + endings[k], 0);
  if (total === 0) return <Chip label="no endings yet" ghost casing="lower" />;
  return (
    <span className={o.kinds} role="img" aria-label={ENDING_KINDS.filter((k) => endings[k] > 0).map((k) => `${endings[k]} ${k}`).join(", ") + " endings"}>
      {ENDING_KINDS.filter((k) => endings[k] > 0).map((k) => (
        <span key={k} className={o.kind} data-kind={k} aria-hidden="true">
          <i className={o.diamond} />
          {endings[k]}
          <span className={o.kindWord}>{k}</span>
        </span>
      ))}
    </span>
  );
}

/** Written, drawn, cast, voiced: each department's done of its whole. */
export function Departments({ g }: { readonly g: OverviewGame }) {
  return (
    <span className={o.depts}>
      <Tally value={g.written} of={g.screens} label="written" />
      <Tally value={g.drawn} of={g.screens} label="drawn" />
      <Tally value={g.cast} of={g.roles} label="cast" />
      <Tally value={g.voiced} of={g.lines} label="voiced" />
    </span>
  );
}

/** The face of a game with no picture here: its concept's look, in words, over a ground in its stage's tone. */
export function LookFace({ g, size = "lg" }: { readonly g: OverviewGame; readonly size?: "lg" | "sm" }) {
  return (
    <span className={o.lookFace} data-size={size} data-stage={g.stage}>
      {g.concept !== undefined ? (
        <span className={o.lookText}>{g.concept.look}</span>
      ) : (
        <span className={o.lookNone}>no concepts yet</span>
      )}
      {g.coverAbsent !== undefined && g.coverAbsent !== "not drawn" && <span className={o.where}>{g.coverAbsent}</span>}
    </span>
  );
}

/** A picture at a grid width, or the hatch naming where it is. */
export function Pic({ src, alt, width, className, absent }: { readonly src: string | undefined; readonly alt: string; readonly width: number; readonly className?: string; readonly absent: string }) {
  if (src !== undefined) return <Plate src={src} alt={alt} width={width} lazy className={className} />;
  return <PlateMissing label={`${alt}, ${absent}`} className={className} />;
}
