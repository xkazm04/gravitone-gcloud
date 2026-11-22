"use client";

// A PROPOSAL CARD (spark canvas-agent): one write the agent proposes, in the work's own words - what changes, on
// which lots or places, and the agent's reason - with Accept and Dismiss. Accept runs the screen's own act
// (../../../_agent/apply.ts acceptProposal), so the optimism, rollback and toast are the button's; then the press is
// filed as the person's turn so the agent sees it. A spend names its vendors the way the audio desk's primary act
// does (../audio/PrimaryBar.tsx `primary`). Once answered the card shows the outcome, and a failure its own words.

import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { answerOf } from "../../../../../_chat/turns.ts";
import { acceptProposal } from "../../../_agent/apply.ts";
import { SPENDS, type Answer, type Proposal } from "../../../_agent/kinds.ts";
import type { CanvasStore } from "../../store.ts";
import { CHAIN, DECIDE, STANCES, type DecideKey } from "../../tables.ts";
import type { Thread } from "./useThread.ts";
import c from "./chat.module.css";

const DECIDE_KEYS: readonly DecideKey[] = ["voice", "music", "sound"];

const lot = (st: CanvasStore, id: string): string => st.scene.itemBy.get(id)?.label ?? id;
const lots = (st: CanvasStore, ids: readonly string[]): string => ids.map((id) => lot(st, id)).join(" · ");

/** What the proposal changes, in the work's words. */
export function changeOf(st: CanvasStore, p: Proposal): string {
  switch (p.verb) {
    case "verdicts":
      return p.input.changes.map((x) => `${x.verdict ?? "clear"} ${lot(st, x.node)}${x.reasons.length > 0 ? ` (${x.reasons.join(", ")})` : ""}`).join(" · ");
    case "undo":
      return `undo the last verdict in ${p.input.packet}`;
    case "commit":
      return `commit ${p.input.packets.join(", ")}`;
    case "note": {
      const s = STANCES.find((x) => x.key === p.input.stance);
      return `note on ${p.input.name}${s === undefined ? "" : ` · ${s.glyph} ${s.name}`}${p.input.text === "" ? "" : `: ${p.input.text}`}`;
    }
    case "unnote": {
      const n = st.ui.notes.find((x) => x.id === p.input.id);
      return `remove the note${n === undefined ? ` ${p.input.id}` : ` on ${n.name}${n.text === "" ? "" : `: ${n.text}`}`}`;
    }
    case "goal":
      return `goal: ${p.input.text}${p.input.targets.length > 0 ? ` · ${p.input.targets.map((x) => `${x.channel} ${x.n}`).join(", ")}` : ""}`;
    case "pause": {
      const r = st.scene.rivers.find((x) => x.group === p.input.ref);
      return `${p.input.paused ? "pause" : "resume"} ${r?.name ?? p.input.ref}`;
    }
    case "split":
      return `split ${Object.entries(p.input.audience).map(([k, v]) => `${k} ${v}`).join(" · ")}`;
    case "audio": {
      const a = p.input;
      if (a.verb === "decide") return `decide ${lot(st, a.node)}: voice ${a.decision.voice} · music ${a.decision.music} · sound ${a.decision.sound}`;
      if (a.verb === "move") return `move slot ${a.slot} by ${a.by} days`;
      if (a.verb === "cancel" || a.verb === "publish") return `${a.verb} slot ${a.slot}`;
      if (a.verb === "run") return `generate + lay ${lots(st, a.nodes)}${a.toCalendar ? ` → calendar every ${a.cadence} days` : ""}`;
      if (a.verb === "schedule") return `slot ${lots(st, a.nodes)} every ${a.cadence} days`;
      return `brief ${lots(st, a.nodes)}`;
    }
    case "swapAccept": {
      const core = st.prod.cores.find((x) => x.id === p.input.core);
      const prod = st.prod.productions.find((x) => x.id === p.input.production);
      return `cast ${core?.name ?? p.input.core} in ${prod?.title ?? p.input.production}`;
    }
    case "productionVerdict":
      return `${p.input.verdict ?? "clear"} ${p.input.node} in ${st.prod.productions.find((x) => x.id === p.input.production)?.title ?? p.input.production}`;
  }
}

/** The vendors a spend calls: each reel's decided producers, else the generate step's (tables.ts CHAIN). */
export function spendOf(st: CanvasStore, p: Proposal): string | null {
  if (!SPENDS(p) || p.verb !== "audio" || p.input.verb !== "run") return null;
  const vendors = new Set<string>();
  for (const id of p.input.nodes) {
    const dec = st.scene.itemBy.get(id)?.audio?.decision ?? null;
    for (const k of DECIDE_KEYS) {
      const v = DECIDE[k].opts.find((o) => dec !== null && o.key === dec[k])?.vendor;
      if (v !== undefined) vendors.add(v);
    }
  }
  const gen = CHAIN.find((x) => x.key === "generate");
  return vendors.size > 0 ? [...vendors].join(" · ") : `${gen?.vendor ?? ""} · ${gen?.cost ?? ""}`;
}

const OUTCOME = { accepted: { label: "accepted", tone: "emerald" }, dismissed: { label: "dismissed", tone: "neutral" }, failed: { label: "failed", tone: "rose" } } as const;

/** The person's last answer to this proposal, in the thread (the shared rule, ../../../../../_chat/turns.ts). */
const answerOfThread = (thread: Thread, id: string): Answer | null => answerOf(thread.turns, id);

export function ProposalCard({ st, thread, p }: { readonly st: CanvasStore; readonly thread: Thread; readonly p: Proposal }) {
  const [pressing, setPressing] = useState(false);
  const done = answerOfThread(thread, p.id);
  const spend = spendOf(st, p);
  const accept = async (): Promise<void> => {
    setPressing(true);
    try {
      const o = await acceptProposal(st, p);
      await thread.answer({ proposal: p.id, outcome: o.outcome, ...(o.error === undefined ? {} : { error: o.error }) });
    } finally {
      setPressing(false);
    }
  };
  const dismiss = (): void => void thread.answer({ proposal: p.id, outcome: "dismissed" });
  return (
    <section className={c.proposal} data-role="proposal" data-verb={p.verb} aria-label={`proposal: ${p.verb}`}>
      <p className={c.change}>{changeOf(st, p)}</p>
      {p.why !== "" && <p className={c.why}>{p.why}</p>}
      {spend !== null && (
        <p className={c.cost}>
          <Chip label="spends" tone="amber" casing="lower" />
          <span>{spend}</span>
        </p>
      )}
      {done === null ? (
        <div className={c.acts}>
          <Button label="Accept" size="sm" tone={spend === null ? "cyan" : "amber"} solid pending={pressing} disabled={pressing} onPress={() => void accept()} />
          <Button label="Dismiss" size="sm" disabled={pressing} onPress={dismiss} />
        </div>
      ) : (
        <div className={c.acts}>
          <Chip label={OUTCOME[done.outcome].label} tone={OUTCOME[done.outcome].tone} dot={done.outcome !== "dismissed"} casing="lower" />
          {done.error !== undefined && <ErrorLine message={done.error} />}
        </div>
      )}
    </section>
  );
}
