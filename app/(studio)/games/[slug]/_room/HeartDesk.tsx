"use client";

// THE HEART DESK (spark dating-sim WP-E): beside the Rules desk, over the room, opened from the column when mechanics `heart`
// or `world` is on. On the left her heart (./HeartCard.tsx) and the world live scenes are written in (tone, limits); on the
// right the beats - the landmark screens in beat order with the live scenes each may wait, the ask with the condition that
// makes it a yes in the room's words - then the live runs and the trial reports (./HeartRuns.tsx). Every write is the owner's
// (../_actions/heart.ts, ./runs.ts); the room is read again after it.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { TextArea } from "@gt/ui/components/field/Field.tsx";
import { LevelSheet } from "@gt/ui/components/sheet/LevelSheet.tsx";
import { RULES } from "@gt/ui/keymap/rulesBindings";
import { landmarksOf, WORLD_MAX } from "@gt/domain/gameWorld";

import { GiveHeart, HeartCard } from "./HeartCard.tsx";
import { HeartRuns, HeartTrials } from "./HeartRuns.tsx";
import { CondChip, SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import h from "./heart.module.css";

const limitsOf = (s: string): readonly string[] =>
  s
    .split("\n")
    .map((x) => x.trim().slice(0, WORLD_MAX.limit))
    .filter((x) => x !== "")
    .slice(0, WORLD_MAX.limits);

function World() {
  const { m, acts, refresh, locked } = useRoom();
  const g = m.view.game;
  const held = { tone: g.world?.tone ?? "", limits: (g.world?.limits ?? []).join("\n") };
  const [d, setD] = useState(held);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const off = acts.heart === undefined || locked !== undefined;
  const dirty = d.tone !== held.tone || d.limits !== held.limits;
  const save = async (): Promise<void> => {
    const act = acts.heart?.world;
    if (act === undefined || busy) return;
    setBusy(true);
    setError(undefined);
    const world = d.tone.trim() === "" ? null : { tone: d.tone.trim(), limits: [...limitsOf(d.limits)] };
    const r = await act({ slug: g.slug, world, expectUpdatedAt: g.updatedAt }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
    setBusy(false);
    if (!r.ok) setError(r.error.error);
    else refresh();
  };
  return (
    <section className={h.card} data-role="world" aria-label="World">
      <label className={h.field}>
        <span className={h.key}>tone</span>
        <TextArea label="world: tone" value={d.tone} maxLength={WORLD_MAX.tone} rows={2} disabled={off} onChange={(tone) => setD((x) => ({ ...x, tone }))} />
      </label>
      <label className={h.field}>
        <span className={h.key}>
          limits · {limitsOf(d.limits).length}/{WORLD_MAX.limits}
        </span>
        <TextArea label="world: limits, one per line" value={d.limits} rows={4} disabled={off} onChange={(limits) => setD((x) => ({ ...x, limits }))} />
      </label>
      {error !== undefined && <ErrorLine message={error} live />}
      <div className={h.foot}>
        <Button label={d.tone.trim() === "" && g.world !== undefined ? "clear world" : "save world"} size="sm" tone="cyan" pending={busy} disabled={off || !dirty} onPress={() => void save()} />
        {dirty && <Button label="revert" size="sm" disabled={busy} onPress={() => setD(held)} />}
      </div>
    </section>
  );
}

function Beats() {
  const { m, select, dispatch } = useRoom();
  const g = m.view.game;
  const beats = landmarksOf(g.screens);
  const asks = g.screens.filter((s) => s.ask !== undefined);
  const go = (id: string): void => {
    dispatch({ type: "heart", open: false });
    select(id, "centre");
  };
  return (
    <>
      <SectionLabel variant="panel" text="Beats" count={beats.length} />
      <ul className={h.list} data-role="beats">
        {beats.map((b) => {
          const s = m.screen.get(b.screenId);
          return (
            <li key={b.screenId} className={h.item} data-role="beat">
              <span className={h.beat} aria-label={`beat ${b.beat}`}>
                {b.beat}
              </span>
              <button type="button" className={h.title} onClick={() => go(b.screenId)}>
                {s?.title ?? b.screenId}
              </button>
              <span className={h.mono}>{b.screenId}</span>
              <Chip label="within" value={`${b.withinScenes} scene${b.withinScenes === 1 ? "" : "s"}`} casing="lower" ghost />
              {s?.ask !== undefined && <Chip label="ask" tone="rose" casing="lower" />}
              {s?.ending !== undefined && <Chip label={s.ending.name} tone="amber" casing="lower" />}
            </li>
          );
        })}
      </ul>
      {asks.length > 0 && <SectionLabel variant="panel" text="The ask" count={asks.length} />}
      <ul className={h.list} data-role="asks">
        {asks.map((s) =>
          s.ask === undefined ? null : (
            <li key={s.id} className={h.item} data-role="ask">
              <button type="button" className={h.title} onClick={() => go(s.id)}>
                {s.title}
              </button>
              <span className={h.mono}>{m.roleName(s.ask.roleId)}</span>
              <span className={h.key}>yes when</span>
              <CondChip text={m.when(s.ask.yes)} />
            </li>
          ),
        )}
      </ul>
    </>
  );
}

export function HeartDesk() {
  const { m, dispatch } = useRoom();
  const g = m.view.game;
  const close = (): void => dispatch({ type: "heart", open: false });
  const hearts = g.roles.filter((r) => r.heart !== undefined);
  const without = g.roles.filter((r) => r.heart === undefined);
  return (
    <LevelSheet trail={[{ label: g.title, onPress: close }]} here="Heart" mode={RULES} back="Room" onClose={close}>
      <div className={h.desk} data-role="heart-desk">
        <div className={h.col}>
          <SectionLabel variant="panel" text="Her heart" count={hearts.length} />
          {hearts.map((r) => (
            <HeartCard key={`${r.id}:${g.updatedAt}`} role={r} />
          ))}
          {g.mechanics?.heart !== undefined && <GiveHeart roles={without} />}
          <SectionLabel variant="panel" text="World" />
          <World key={g.updatedAt} />
        </div>
        <div className={h.col}>
          <Beats />
          <HeartRuns />
          <HeartTrials />
        </div>
      </div>
    </LevelSheet>
  );
}
