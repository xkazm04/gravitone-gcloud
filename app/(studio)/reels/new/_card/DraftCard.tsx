"use client";

// THE DRAFT CARD (WP-C): the idea a reel is made from - the old idea form's title, hook, path and slug, still the
// person's to edit by hand; the agent's sourcing plan and its estimate of the continuity gate; the newest moodboard
// with the person's pick. The counters only mirror parseIdea's limits (lib/reel/state.ts, pinned by a test through
// ../slug.ts IDEA_LIMITS); a refusal comes back in parseIdea's own sentence.

import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field, TextArea } from "@gt/ui/components/field/Field.tsx";

import { latestMoodboard, slugShown } from "../_agent/draft.ts";
import { GATE_FLOORS, GATE_KEYS, type Draft, type GateKey } from "../_agent/kinds.ts";
import type { ReelCtx } from "../_chat/ctx.ts";
import { Frame } from "../_chat/Pieces.tsx";
import { TRANSCRIPT_MAX } from "../../../../../lib/reel/moodboard.ts";
import { IDEA_LIMITS } from "../slug.ts";
import s from "./card.module.css";

const GATE_WORDS: Readonly<Record<GateKey, string>> = { steps: "steps", onScreen: "on screen", leadChanges: "lead changes", overtakes: "overtakes", events: "events" };

function Count({ n, max, min = false }: { readonly n: number; readonly max: number; readonly min?: boolean }) {
  const bad = min ? n < max : n > max;
  return <Chip label={min ? `≥ ${max}` : `≤ ${max}`} value={n} tone={n === 0 ? "neutral" : bad ? "rose" : "emerald"} casing="lower" name={`${n} characters, ${min ? "at least" : "at most"} ${max}`} />;
}

function Gate({ draft }: { readonly draft: Draft }) {
  const g = draft.gate;
  if (g === undefined) return null;
  return (
    <div className={s.gate} role="group" aria-label="continuity gate, estimated">
      {GATE_KEYS.map((k) => (
        <Chip key={k} label={GATE_WORDS[k]} value={g[k]} tone={g[k] >= GATE_FLOORS[k] ? "emerald" : "amber"} casing="lower" name={`${GATE_WORDS[k]}: ${g[k]} estimated, floor ${GATE_FLOORS[k]}`} />
      ))}
    </div>
  );
}

export function DraftCard({ ctx }: { readonly ctx: ReelCtx }) {
  const { draft, setDraft } = ctx;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const set = (patch: Partial<Draft>): void => setDraft({ ...draft, ...patch });
  const slug = slugShown(draft);
  const board = latestMoodboard(ctx.thread.turns);

  async function create(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const refused = await ctx.create(draft);
      if (refused !== null) setError(refused);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={s.card}
      aria-label="Draft"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <div className={s.line}>
        <Field label="title" value={draft.title} onChange={(v) => set({ title: v })} maxLength={IDEA_LIMITS.title + 20} placeholder="Who led the box office, 1977–2025" />
        <Count n={draft.title.length} max={IDEA_LIMITS.title} />
      </div>
      <div className={s.line}>
        <Field label="hook, a question" value={draft.hook} onChange={(v) => set({ hook: v })} maxLength={IDEA_LIMITS.hook + 20} placeholder="Which studio owned the summer?" />
        <Count n={draft.hook.length} max={IDEA_LIMITS.hook} />
        <Chip label="?" tone={draft.hook.trim().endsWith("?") ? "emerald" : "neutral"} name={draft.hook.trim().endsWith("?") ? "ends with a question mark" : "no question mark yet"} />
      </div>
      <div className={s.line}>
        <TextArea label="path: why someone keeps watching, with names and dates" value={draft.path} onChange={(v) => set({ path: v })} maxLength={4000} rows={3} placeholder="Paramount leads to 1985, Disney takes it with The Lion King in 1994, Marvel holds it from 2012" />
        <Count n={draft.path.trim().length} max={IDEA_LIMITS.path} min />
      </div>
      <div className={s.line}>
        <TextArea label="sourcing plan: the source, its licence, what one row is" value={draft.plan ?? ""} onChange={(v) => set({ plan: v })} maxLength={1200} rows={2} placeholder="OICA production statistics, CC BY; one row per country per year" />
      </div>
      <div className={s.line}>
        <TextArea label="frame transcript: one line per region" value={draft.transcript ?? ""} onChange={(v) => set({ transcript: v })} maxLength={TRANSCRIPT_MAX} rows={3} placeholder="top left: the year, 160 px condensed" />
      </div>
      <Gate draft={draft} />
      {board !== null && (
        <div className={s.board} role="group" aria-label="moodboard">
          {board.images.map((img) => (
            <Frame key={img.sha} ctx={ctx} img={img} size="lg" />
          ))}
        </div>
      )}
      <div className={s.line}>
        <Field label="slug" value={slug} onChange={(v) => set({ slug: v })} maxLength={60} />
        <span className={s.mono}>{`/reels/${slug}`}</span>
      </div>
      {error !== undefined && <ErrorLine message={error} live />}
      {ctx.saveError !== null && <ErrorLine message={ctx.saveError} />}
      <div className={s.foot}>
        <Button label="Create reel" tone="emerald" solid pending={busy} disabled={slug === "" || draft.title.trim() === ""} submit />
        <Button label="Cancel" href="/reels" />
      </div>
    </form>
  );
}
