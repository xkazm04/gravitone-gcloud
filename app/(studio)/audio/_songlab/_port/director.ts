// THE LAB'S CONVERSATION FROM THE RELAY (spark yue2-song-lab S2; the whole thread since spark
// audio-compose-unify S3): the lab thread (lib/yue2/labRelay.ts `labThread`: the owner's `audio.lab.say`
// directions and the agent's `audio.lab.turn` answers, oldest first), the owner's keeps and drops
// (lib/yue2/proposals.ts `decisions`) and presence fold into the transcript the drawer draws. Pure and
// shared by both sides of the port.
//
// Every say and every turn of the session, in the order they were said; each turn keeps its OWN ran,
// learned and proposals (S2's band showed only the newest turn's, and hid a dropped proposal - a
// transcript keeps it, answered). A direction no turn answers yet is the waiting one, and while nobody
// listens the unanswered directions are counted as the inbox.
import type { LabSay, LabTurn } from "@gt/domain/audio.yue2.lab";
import type { DetailItem, ProposalState } from "@gt/ui/components/songlab/songlab.ts";

import type { LabThreadView, LabTurnView } from "./port.ts";
import { hhmm } from "./words.ts";

export type ThreadInput = {
  readonly presence: "listening" | "nobody";
  readonly session?: string;
  readonly says: readonly LabSay[];
  readonly turns: readonly LabTurn[];
  readonly decisions: Readonly<Record<string, "kept" | "dropped">>;
};

/** `queue_pairs: booked 15 matches` -> its act and its line; a plain sentence keeps a dot for its act. */
export function item(text: string): DetailItem {
  const m = /^([a-z_]{2,16}):\s+(.+)$/.exec(text);
  return m === null ? { k: "·", line: text } : { k: m[1] ?? "·", line: m[2] ?? text };
}

export function threadOf(input: ThreadInput): LabThreadView {
  const last = input.turns[input.turns.length - 1];
  const answered = new Set(input.turns.flatMap((t) => (t.answers === undefined ? [] : [t.answers])));
  const lastTurnAt = last?.at ?? "";
  // A say is unanswered when no turn names it and no turn came after it.
  const unanswered = input.says.filter((s) => !answered.has(s.turnId) && s.at > lastTurnAt);
  const state = (id: string): ProposalState => input.decisions[id] ?? "open";
  const said: { readonly at: string; readonly n: number; readonly turn: LabTurnView }[] = [
    ...input.says.map((s, n) => ({ at: s.at, n, turn: { id: s.turnId, from: "user" as const, text: s.text, at: hhmm(s.at) } })),
    ...input.turns.map((t, n) => ({
      at: t.at,
      n: input.says.length + n,
      turn: {
        id: t.turnId,
        from: "agent" as const,
        at: hhmm(t.at),
        text: t.line,
        ran: t.ran.map(item),
        learned: t.learned.map(item),
        proposals: t.proposals.map((p) => ({ turnId: t.turnId, id: p.id, kind: p.kind, label: p.label, why: p.why, state: state(p.id) })),
      },
    })),
  ];
  // By the time each was said; a say and the turn filed in the same instant keep the say first.
  said.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.n - b.n));
  const session = input.session ?? input.says[0]?.session ?? last?.session;
  return {
    presence: input.presence,
    ...(session === undefined ? {} : { session }),
    turns: said.map((x) => x.turn),
    waiting: unanswered[unanswered.length - 1]?.turnId ?? null,
    inbox: input.presence === "nobody" ? unanswered.length : 0,
  };
}

/** The newest answer and what was said after it: the drawer's closed face (the newest say before any answer). */
export function lastOf(turns: readonly LabTurnView[]): readonly LabTurnView[] {
  const i = turns.findLastIndex((t) => t.from === "agent");
  return turns.slice(i < 0 ? -1 : i);
}
