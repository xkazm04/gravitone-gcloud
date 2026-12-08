"use client";

// THE PACKET REVIEW (prototype index.html :625-682): the article on the left, what the machine
// checked and what reviewers said on the right, and three ends - Approve (A), Reject (R), or
// send an edit plan back (⇧E) for another turn. ↑/↓ walk the sections, E opens a note under
// the focused one; inside the note Tab cycles the five directives, ⏎ attaches, Esc cancels.
//
// Approve and Reject are verdicts on the focused item, written through the gate like any other,
// then the commit flow shows what the commit will do before it does it (decision 6) - the
// prototype approved in one key and showed nothing. The review decides EVERY item: a packet of
// one (an article) commits at once; a packet of several (a Dojo review's claims) shows an item
// strip in the side panel, decides the focused item, moves on to the next undecided one, and
// commits only when all hold a verdict. Items are walked by the strip's chips - board.review has
// no verb for it, and the keymap registry is not this file's to extend. A reject names the source's reasons
// (CHECK_DIMENSIONS for an article) from the chips in the side panel. The edit plan is the
// prototype's EditNote list, sent as the structured plan (decision 8); the adapter renders it
// to v1's rework note.
//
// APPROVE -> CALENDAR (prototype :659, :842-850; Phase 6): a source whose kept subject is
// publishable (./schedule.ts SCHEDULE_CHANNELS - an article, by its blog pull request) shows the
// calendar control beside the oracle, proposed at the prototype's next-day 08:00 UTC, and Approve
// carries the schedule as the verdict's note. The applier makes the slot from that note in the
// commit's own apply; nothing is scheduled before the commit, and a schedule changed after the
// preview is a stale preview like any other decision.
import { Fragment, useEffect, useRef, useState } from "react";

import type { EditDirective, EditNote as Note } from "@gt/domain/board";

import type { BoardPacket } from "../../board/port.ts";
import type { BoardVerdict } from "../../board/boardGate.ts";
import { cycleDirective, noteText } from "../../board/commit.ts";
import { useKeys } from "../../keymap/dispatch.ts";
import { Button } from "../button/Button.tsx";
import { Chip } from "../chip/Chip.tsx";
import { DeskFrame, OracleStrip } from "../desk/Desk.tsx";
import { CapsHeading } from "../heading/CapsHeading.tsx";
import { Tip } from "../hint/Tip.tsx";
import { Keycaps } from "../keycaps/Keycaps.tsx";
import { PipRow } from "../piprow/PipRow.tsx";
import { Tally } from "../tally/Tally.tsx";
import { ApproveSchedule } from "./ApproveSchedule.tsx";
import { ArticlePage, EditNote } from "./ArticlePage.tsx";
import { seedReasons, stepItems } from "./packetItems.ts";
import { encodeSchedule, proposeAt, scheduleChannels, type ScheduleIntent } from "./schedule.ts";
import s from "./Review.module.css";

export type PacketReviewProps = {
  readonly packet: BoardPacket;
  readonly verdicts: Readonly<Record<string, BoardVerdict>>;
  readonly decide: (ids: readonly string[], v: BoardVerdict | null, label: string) => void;
  readonly onCommit: () => void;
  readonly onSendPlan: (plan: readonly Note[]) => void;
  readonly busy?: boolean;
  readonly announce?: (message: string) => void;
  readonly keys?: boolean;
  /** The proposal's clock (the kit pins it); absent, the browser's. */
  readonly nowMs?: number;
};

/** The verdict an approve gives: a scheduled source carries the schedule (and the notes inside it)
 *  as its note; a source that only keeps a note (a step review) carries the notes themselves; a
 *  source that keeps none (noteMax 0, a Dojo review) and an approve with nothing attached stay bare. */
export function keepVerdictOf(schedule: ScheduleIntent | null, notes: string, noteMax: number): BoardVerdict {
  if (schedule === null) return notes === "" || noteMax <= 0 ? { verdict: "keep", reasons: [] } : { verdict: "keep", reasons: [], note: notes.slice(0, noteMax) };
  return { verdict: "keep", reasons: [], note: encodeSchedule({ ...schedule, ...(notes === "" ? {} : { notes }) }).slice(0, noteMax) };
}

/** What an approve does to the attached notes: nothing, drops them (a source that keeps none), or
 *  cuts them to the source's bound. `used` is the characters the note would hold, schedule line
 *  included, which is the line that is never the part cut. */
export type NoteFit = { readonly kind: "fits" | "dropped" | "cut"; readonly used: number; readonly max: number };

export function noteFit(schedule: ScheduleIntent | null, notes: string, noteMax: number): NoteFit {
  if (notes === "") return { kind: "fits", used: 0, max: noteMax };
  if (noteMax <= 0) return { kind: "dropped", used: notes.length, max: 0 };
  const used = schedule === null ? notes.length : encodeSchedule({ ...schedule, notes }).length;
  return { kind: used > noteMax ? "cut" : "fits", used, max: noteMax };
}

/** The keymap facts a review holds: a draft to annotate, and a calendar slot the approve fills. */
function reviewFacts(draft: boolean, calendar: boolean): string[] {
  return [...(draft ? ["draft"] : []), ...(calendar ? ["calendar"] : [])];
}

export function PacketReview({ packet, verdicts, decide, onCommit, onSendPlan, busy = false, announce = () => undefined, keys = true, nowMs }: PacketReviewProps) {
  const { view, present } = packet;
  const doc = present.review;
  const [at, setAt] = useState(0);
  const item = view.items[at];
  const many = view.items.length > 1;
  const ids = view.items.map((x) => x.id);
  const n = doc?.sections.length ?? 0;
  const [focus, setFocus] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const [directive, setDirective] = useState<EditDirective>("more_weight");
  const [text, setText] = useState("");
  const [plan, setPlan] = useState<readonly Note[]>([]);
  const [reasons, setReasons] = useState<readonly string[]>(() => seedReasons(verdicts, item?.id));
  const channels = scheduleChannels(view.source);
  const [schedule, setSchedule] = useState<ScheduleIntent | null>(() => {
    const first = channels[0];
    return first === undefined ? null : { channel: first, publishAt: proposeAt(nowMs ?? Date.now()) };
  });

  // A section the reader walks to is brought into view; the first render is not a walk, and the
  // query stays inside this review (the kit mounts one far down a page that scrolls inside its body).
  const root = useRef<HTMLDivElement>(null);
  const walked = useRef(focus);
  useEffect(() => {
    if (walked.current === focus) return;
    walked.current = focus;
    root.current?.querySelector(`[data-sec="${focus}"]`)?.scrollIntoView({ block: "nearest" });
  }, [focus]);

  const openNote = (i: number) => {
    setFocus(i);
    setEditing(i);
    setText("");
  };
  const attach = () => {
    const sec = editing === null ? undefined : doc?.sections[editing];
    if (sec === undefined || editing === null) return;
    setPlan((p) => [...p, { section: sec.id, directive, text: noteText(directive, text) }]);
    setEditing(null);
    announce(`note attached to §${editing + 1}`);
  };
  const verdict = (v: "keep" | "reject") => {
    // A second press while a write or a preview is in flight is the same act again, not a new one.
    if (item === undefined || busy) return;
    const step = stepItems(ids, verdicts, at);
    if (step === null) return;
    const given: BoardVerdict = v === "keep" ? keepVerdict() : { verdict: "reject", reasons };
    decide([step.decide], given, view.title ?? view.id);
    if (step.commit) {
      onCommit();
      return;
    }
    if (step.next !== null) {
      focusItem(step.next);
      announce(`${nameOf(step.next)} · next to decide`);
    }
  };
  const focusItem = (i: number) => {
    setAt(i);
    setReasons(seedReasons(verdicts, ids[i]));
  };
  const nameOf = (i: number) => view.items[i] === undefined ? "" : (present.items[view.items[i].id]?.label ?? view.items[i].id);
  // The attached notes ride with the approve, as the prototype's decide({notes}) kept them.
  const notesText = plan.map((p) => `§${sectionNo(p.section)} ${p.directive}: ${p.text}`).join("\n");
  const fit = noteFit(schedule, notesText, view.reasons.noteMax);
  const keepVerdict = () => {
    if (fit.kind === "dropped") announce(`approve · ${plan.length} notes dropped, this source keeps none`);
    else if (fit.kind === "cut") announce(`approve · notes cut to ${fit.max} characters`);
    return keepVerdictOf(schedule, notesText, view.reasons.noteMax);
  };
  const send = () => {
    // The same door as a verdict: returning the packet while its commit is in flight races it.
    if (busy) return;
    if (plan.length === 0) {
      announce("edit plan · attach a note first");
      return;
    }
    onSendPlan(plan);
  };

  useKeys(
    "board.review",
    {
      "prev-section": () => setFocus((f) => Math.max(0, f - 1)),
      "next-section": () => setFocus((f) => Math.min(Math.max(0, n - 1), f + 1)),
      note: () => openNote(focus),
      "send-edit-plan": send,
      approve: () => verdict("keep"),
      reject: () => verdict("reject"),
      directive: ({ cap }) => setDirective((d) => cycleDirective(d, cap.startsWith("⇧"))),
      attach,
      "cancel-note": () => setEditing(null),
    },
    { facts: reviewFacts(doc !== undefined, channels.length > 0), enabled: keys },
  );

  const toggle = (r: string) =>
    setReasons((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : cur.length >= view.reasons.max ? cur : view.reasons.list.filter((x) => x === r || cur.includes(x))));
  const sectionNo = (id: string) => (doc?.sections.findIndex((x) => x.id === id) ?? -1) + 1;

  return (
    <DeskFrame
      title={doc?.title ?? view.title ?? view.id}
      {...(present.meta !== undefined ? { meta: present.meta } : {})}
      marks={present.oracle !== undefined && <OracleStrip oracle={present.oracle} />}
      foot={
        <>
          <Keycaps mode="board.review" label="review keys" facts={new Set(reviewFacts(doc !== undefined, channels.length > 0))} />
          <div className={s.ends}>
            <Button label="Reject" tone="rose" shortcut={{ mode: "board.review", verb: "reject" }} onPress={() => verdict("reject")} />
            <Button label={`Edit plan · ${plan.length}`} tone="amber" shortcut={{ mode: "board.review", verb: "send-edit-plan" }} onPress={send} />
            <Button label={schedule === null ? "Approve" : "Approve → calendar"} tone="emerald" shortcut={{ mode: "board.review", verb: "approve" }} onPress={() => verdict("keep")} />
          </div>
        </>
      }
    >
      <div ref={root} className={s.review} data-component="PacketReview">
        <div className={s.pageWrap}>
          {doc === undefined ? (
            <article className={s.article}>
              <span className={s.illus}>
                <Chip label="draft text not in this export" ghost />
              </span>
              <h1 className={s.h1}>{view.title ?? view.id}</h1>
            </article>
          ) : (
            <ArticlePage
              doc={doc}
              plan={plan}
              focus={focus}
              editing={editing}
              onFocus={setFocus}
              onNote={openNote}
              editor={<EditNote onAttach={attach} directive={directive} text={text} onDirective={setDirective} onText={setText} section={(editing ?? 0) + 1} />}
            />
          )}
        </div>
        <aside className={s.side}>
          {schedule !== null && <ApproveSchedule channels={channels} value={schedule} onChange={setSchedule} />}
          {many && (
            <>
              <div className={s.sideHead}>
                <CapsHeading text="items" />
                <PipRow looks={ids.map((id) => (verdicts[id] === undefined ? "awaiting" : verdicts[id].verdict === "keep" ? "done" : "failed"))} label={`${ids.filter((id) => verdicts[id] !== undefined).length} of ${ids.length} decided`} />
              </div>
              <div className={s.reasons} role="group" aria-label="items">
                {ids.map((id, i) => (
                  <Chip key={id} label={nameOf(i)} casing="lower" {...(verdicts[id] === undefined ? {} : { value: verdicts[id].verdict })} tone={verdicts[id] === undefined ? "neutral" : verdicts[id].verdict === "keep" ? "emerald" : "rose"} pressed={i === at} onPress={() => focusItem(i)} />
                ))}
              </div>
            </>
          )}
          <CapsHeading text="oracle · before gate" />
          {(doc?.checks ?? []).map((c) => (
            <div key={c.name} className={s.checkrow}>
              <span>{c.name}</span>
              <b className={c.ok ? s.ok : s.bad}>{c.value}</b>
            </div>
          ))}
          {doc !== undefined && doc.reviewers.length > 0 && (
            <>
              <div className={s.sideHead}>
                <CapsHeading text="reviewers" />
                <PipRow looks={doc.reviewers.map((r) => (r.vote === "approve" ? "done" : "awaiting"))} label={`${doc.reviewers.filter((r) => r.vote === "approve").length} of ${doc.reviewers.length} approve`} />
              </div>
              {doc.reviewers.map((r) => (
                <div key={r.who} className={r.vote === "approve" ? s.rev : s.revRequest}>
                  <div className={s.who}>
                    <span>{r.who}</span>
                    <span className={r.vote === "approve" ? s.ok : s.ask}>{r.vote}</span>
                  </div>
                  {r.note}
                </div>
              ))}
            </>
          )}
          <CapsHeading text="edit plan" tally={{ value: plan.length, label: "notes" }} />
          {fit.kind === "cut" && <Tally value={fit.used} of={fit.max} label="characters" />}
          {fit.kind === "dropped" && <Tally value={0} of={plan.length} label="notes kept" />}
          {plan.map((p, i) => (
            <div key={`${p.section}:${i}`} className={s.noteChip}>
              <Chip label={`§${sectionNo(p.section)}`} />
              <Chip label={p.directive} tone="amber" casing="lower" />
              <span>{p.text}</span>
            </div>
          ))}
          {view.reasons.list.length > 0 && (
            <>
              <CapsHeading text="reject reasons" />
              <div className={s.reasons} role="group" aria-label="reject reasons">
                {view.reasons.list.map((r) => {
                  const chip = (describedBy?: string) => <Chip label={r} casing="lower" tone={reasons.includes(r) ? "rose" : "neutral"} pressed={reasons.includes(r)} onPress={() => toggle(r)} {...(describedBy === undefined ? {} : { describedBy })} />;
                  const meaning = view.reasons.meaning[r];
                  return meaning === undefined ? (
                    <Fragment key={r}>{chip()}</Fragment>
                  ) : (
                    <Tip key={r} text={meaning} above>
                      {chip}
                    </Tip>
                  );
                })}
              </div>
            </>
          )}
          {doc?.spend !== undefined && (
            <>
              <CapsHeading text="spend" />
              <div className={s.checkrow}>
                <span>run</span>
                <b className={s.bright}>
                  ${doc.spend.low}–{doc.spend.high}
                </b>
              </div>
            </>
          )}
        </aside>
      </div>
    </DeskFrame>
  );
}
