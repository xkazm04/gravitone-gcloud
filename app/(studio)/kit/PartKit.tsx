"use client";

// THE PART WORKSPACE (Phase 4 wave C, L38; STEPS-DESIGN §1): the frame every part editor draws -
// header with the verdict chip, the act bar and undo; the item rail (windowed); the primary; the
// inspector; the part tabs and an upstream break at the foot - drawn here over literal data. The
// prototype has no step editor, so there is no winner page for the frame itself: the style
// contract (docs/next/style-contract/roles.part.json) holds the part tabs to the Plan prototype's
// tab rail, the one object the two share. Nothing a control does here leaves the specimen.

import { useState } from "react";

import type { BeatCompareRow, PartDiff, PartLogLine, PartTab, PartVerdict } from "@gt/domain/partView";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { BeatCompare } from "@gt/ui/components/beatcompare/BeatCompare.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { FrameCanvas, layerKey, type CanvasLayer } from "@gt/ui/components/part/FrameCanvas.tsx";
import { PartTabs } from "@gt/ui/components/part/PartTabs.tsx";
import { PartWorkspace } from "@gt/ui/components/part/PartWorkspace.tsx";
import { RailList } from "@gt/ui/components/part/RailList.tsx";
import { VerdictChip } from "@gt/ui/components/part/VerdictChip.tsx";
import { Trail, type TrailOpen } from "@gt/ui/components/trail/Trail.tsx";

import { inert } from "./ContractHooks.tsx";
import { Row, Section, Spec } from "./Spec.tsx";
import k from "./kit.module.css";

const tab = (key: string, label: string, kind: PartTab["kind"], verdict: PartTab["verdict"], editor = verdict !== null): PartTab => ({ partId: `kit:${key}`, key, kind, label, verdict, editor });
const TABS: readonly PartTab[] = [
  tab("research", "research", "research", "ready"),
  tab("script", "script", "script", "working"),
  tab("frames", "frames", "frames", null, false),
  tab("gate:frames", "◆ frames", "gate", null, false),
  tab("motion", "motion", "motion", null, false),
  tab("cut", "cut", "cut", null, false),
];
const VERDICTS: readonly PartVerdict[] = [
  { state: "empty", codes: [{ code: "no-notebook", text: "no notebook" }] },
  { state: "working", codes: [{ code: "scope-diverged", text: "3 cards moved since the scope was confirmed" }] },
  { state: "ready", codes: [{ code: "scope-confirmed", text: "scope confirmed" }] },
  { state: "blocked", codes: [{ code: "gate-violation", text: "2 gate violation(s) in Why Bitcoin's Price Won't Rise" }, { code: "over-clock", text: "5:00 against a 2:00 clock" }] },
];
const ITEMS = Array.from({ length: 40 }, (_, i) => ({ id: `f-${i + 1}`, title: `Card ${i + 1} — a claim the scope keeps or cuts` }));
// The frames editor's unit (STEPS-DESIGN §2): elements, a figure with no source, a caption; one
// canvas with no plate yet and one as Motion draws it, a mover proposed over it. (A hidden layer is
// drawn faint on purpose - the editor's own state - so it is left off a sheet the legibility lane
// measures.)
const LAYERS: readonly CanvasLayer[] = [
  { id: "e1", layer: "element", role: "box", label: "price panel", x: 8, y: 14, w: 38, h: 46, hidden: false, unsourced: false },
  { id: "e2", layer: "element", role: "rule", label: "baseline", x: 8, y: 72, w: 84, h: 2, hidden: false, accent: true, unsourced: false },
  { id: "t1", layer: "text", role: "kicker", label: "supply", x: 54, y: 14, hidden: false, unsourced: false },
  { id: "t2", layer: "text", role: "figure", label: "21M", x: 54, y: 26, hidden: false, unsourced: true },
  { id: "t3", layer: "text", role: "caption", label: "a cap nobody votes on", x: 54, y: 48, hidden: false, unsourced: false },
];
// A frames part's log as the trail draws it: two dry plate landings, an operator's edit, an agent's
// binding undone, the Board's cull of the first pass, the seed (tiger C1/L2).
const line = (n: number, act: PartLogLine["act"], label: string, by: string, actor: PartLogLine["actor"], extra: Partial<PartLogLine> = {}): PartLogLine => ({ n, act, label, by, actor, at: `2026-11-22T14:${String(10 + n).padStart(2, "0")}:00Z`, undone: false, gate: false, ...extra });
const DRY = { mode: "dry", usd: 0, provider: "codex", model: "codex-image-gen" } as const;
const LINES: readonly PartLogLine[] = [
  line(7, "op", "subject u3", "operator", "operator"),
  line(6, "land", "render-plate u2", "job:part:kit/frames:render-plate:u2:2", "machine", { job: DRY }),
  line(5, "undo", "undo bind t2", "operator", "operator"),
  line(4, "op", "bind t2", "athena", "agent", { undone: true }),
  line(3, "land", "render-plate u2", "job:part:kit/frames:render-plate:u2:1", "machine", { job: DRY }),
  line(2, "land", "gate pkt:step:kit:gate:frames", "board", "machine", { gate: true }),
  line(1, "land", "render plates", "job:part:kit/frames", "machine", { job: { ...DRY, mode: "live", usd: 0.42 } }),
];
const DIFF: PartDiff = {
  n: 6,
  against: null,
  changes: [
    { path: ["units", "u2", "plate", "state"], before: "empty", after: "ready" },
    { path: ["units", "u2", "plate", "url"], before: null, after: "/clips/presets/blueprint.jpg" },
    { path: ["units", "u2", "layers", "t9"], before: "caption", after: null },
  ],
  more: 0,
  groups: [
    { id: "plate:u2", unitId: "u2", kind: "plate", state: "restorable" },
    { id: "layer:u2:t9", unitId: "u2", kind: "layer", state: "moved", by: "operator: subject u2" },
  ],
};

function TrailSpecimen() {
  const [open, setOpen] = useState<TrailOpen | null>({ n: 6, diff: DIFF });
  return (
    <Spec names={["Trail"]} source="trail/Trail.tsx · new: tiger C1 (P06, P16, P20)" wide>
      <Trail label="kit trail" lines={LINES} open={open} onOpen={(n, against) => setOpen({ n, ...(against === undefined ? {} : { against }), diff: { ...DIFF, n, against: against ?? null } })} onClose={() => setOpen(null)} onRevert={inert} onRestore={inert} />
    </Spec>
  );
}

// A model revision of the quiet tariff's chain: one line rewritten, one beat moved, one cut, one
// card re-attributed, one added; and the weights a simulated revision moved.
const COMPARE: readonly BeatCompareRow[] = [
  { key: "hook", change: "kept", before: { at: "0:00", text: "In 2025 a twelve-dollar parcel from overseas started costing more." }, after: { at: "0:00", text: "In 2025 a twelve-dollar parcel from overseas started costing more." }, cardsBefore: [], cardsAfter: [] },
  { key: "answer", change: "rewritten", before: { at: "0:14", text: "An exemption ended. That door closed." }, after: { at: "0:14", text: "An exemption ended: under $800 a parcel skipped the duty, and in August that stopped." }, cardsBefore: ["f-threshold"], cardsAfter: ["f-threshold", "f-global-end"] },
  { key: "door", change: "retimed", before: { at: "0:26", text: "More than a billion parcels a year came through it." }, after: { at: "0:30", text: "More than a billion parcels a year came through it." }, cardsBefore: ["f-volume"], cardsAfter: ["f-volume"] },
  { key: "steelman", change: "kept", before: { at: "0:58", text: "Customs could not see inside a billion parcels." }, after: { at: "0:58", text: "Customs could not see inside a billion parcels." }, cardsBefore: ["steel-man"], cardsAfter: ["f-volume"] },
  { key: "turn-2", change: "cut", before: { at: "1:12", text: "It reached every sender: postal services stopped sending most parcels." }, cardsBefore: ["f-postal"], cardsAfter: [] },
  { key: "close", change: "added", after: { at: "1:32", text: "How much of it you pay is still being counted." }, cardsBefore: [], cardsAfter: ["u-who-pays"] },
];
const WEIGHTS = [
  { cardId: "f-volume", before: 14, after: 22 },
  { cardId: "f-share", before: 6, after: 0 },
];

function CompareSpecimen() {
  return (
    <Spec names={["BeatCompare"]} source="beatcompare/BeatCompare.tsx · lib/script/compare.ts">
      <Row label="model">
        <BeatCompare label="Version 2 against Version 1" rows={COMPARE} />
      </Row>
      <Row label="simulated">
        <BeatCompare label="Version 3 weights" weights={WEIGHTS} />
      </Row>
    </Spec>
  );
}

const PLAN_TABS: readonly PartTab[] = [tab("plan", "Plan", "research", "ready"), tab("runs", "Runs", "script", "working")];

function CanvasSpecimen() {
  const [layers, setLayers] = useState<readonly CanvasLayer[]>(LAYERS);
  const [sel, setSel] = useState<string | null>("text:t2");
  const put = (l: CanvasLayer, patch: Partial<CanvasLayer>) => setLayers((all) => all.map((x) => (layerKey(x) === layerKey(l) ? { ...x, ...patch } : x)));
  return (
    <Spec names={["FrameCanvas"]} source="part/FrameCanvas.tsx · v1 app/_phases/frames/parts.tsx" wide>
      <Row label="frames">
        <FrameCanvas
          label="0:12 supply"
          plate={{ url: null, state: "empty", dry: false }}
          layers={layers}
          selected={sel}
          onSelect={setSel}
          onMove={(l, x, y) => put(l, { x, y })}
          onResize={(l, w, h) => put(l, { w, h })}
        />
      </Row>
      <Row label="motion">
        <FrameCanvas label="0:12 supply · moving" plate={{ url: null, state: "generating", dry: true }} layers={LAYERS} selected={null} movers={[{ label: "21M", verb: "count up", x: 62, y: 34 }]} />
      </Row>
    </Spec>
  );
}

export function PartSection() {
  const [sel, setSel] = useState<string | null>("f-3");
  return (
    <Section id="part">
      <Spec names={["PartWorkspace", "RailList"]} source="part/PartWorkspace.tsx · new: STEPS-DESIGN §1" wide>
        <div className={k.workspace}>
          <PartWorkspace
            trail={[{ label: "Projects", href: "#part" }, { label: "Why the Bitcoin price does not rise", href: "#part" }]}
            here="research"
            verdict={VERDICTS[1] ?? { state: "empty", codes: [] }}
            acts={
              <>
                <Button label="confirm scope" size="sm" tone="emerald" tally={{ value: 32, of: 39, label: "kept" }} onPress={inert} />
                <Button label="run research" size="sm" tone="cyan" onPress={inert} />
              </>
            }
            undo={{ last: "descope f-nov-crash", busy: false, onUndo: inert }}
            rail={{ label: "cards", children: <RailList label="kit cards" items={ITEMS} idOf={(x) => x.id} selected={sel} onSelect={setSel} row={(x) => <span>{x.title}</span>} /> }}
            primary={{ label: "board", children: <span>{sel ?? "—"}</span> }}
            inspector={{ label: "card", children: <span>{ITEMS.find((x) => x.id === sel)?.title ?? "—"}</span> }}
            tabs={TABS}
            current="research"
            href={() => "#part"}
            upstream={[]}
            mode="part.research"
            facts={["card", "item"]}
            running={[{ id: "job:part:kit/research", label: "run research", since: "14:02", stage: "turn 2 of 2" }]}
            next={{ label: "script", href: "#part" }}
          />
        </div>
        <Row label="upstream">
          <div className={k.workspaceShort}>
            <PartWorkspace
              trail={[{ label: "Projects", href: "#part" }]}
              here="script"
              verdict={VERDICTS[0] ?? { state: "empty", codes: [] }}
              acts={<Chip label="compose candidates" value="needs a confirmed scope" tone="amber" casing="lower" />}
              undo={{ last: null, busy: false, onUndo: inert }}
              rail={{ label: "candidates", children: null }}
              primary={{ label: "document", children: null }}
              inspector={null}
              tabs={TABS}
              current="script"
              href={() => "#part"}
              upstream={["research"]}
              mode="part.script"
              failed={{ jobId: "job:part:kit/script", state: "failed", error: "turn 2 of 2: the text seat answered 529 overloaded_error - Overloaded", href: "#part" }}
            />
          </div>
        </Row>
      </Spec>
      <CanvasSpecimen />
      <TrailSpecimen />
      <CompareSpecimen />
      <Spec names={["VerdictChip"]} source="part/VerdictChip.tsx · part.ts VERDICT_LOOK">
        <div className={k.col}>
          {VERDICTS.map((v) => (
            <VerdictChip key={v.state} verdict={v} />
          ))}
        </div>
      </Spec>
      <Spec names={["PartTabs"]} source="part/PartTabs.tsx · projects.css .tabrail">
        <PartTabs tabs={TABS} current="script" href={() => "#part"} />
        <Row label="contract">
          <div data-role="parttabs@part">
            <PartTabs tabs={PLAN_TABS} current="plan" href={() => "#part"} keys={false} />
          </div>
        </Row>
      </Spec>
    </Section>
  );
}
