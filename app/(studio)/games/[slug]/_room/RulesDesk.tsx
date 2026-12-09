"use client";

// THE RULES DESK (spark game-mechanics WP-5): the game's mechanics, each a switch with its params, and the presets that switch
// several on at once. The owner's doctrine: every mechanic is a per-game plugin tuned here, from the one registry
// (@gt/domain/gameMechanics MECHANICS, MECHANIC_TEMPLATES); nothing on this desk names a mechanic the registry does not.
// It stands over the room as the staging desk does (./StagingDesk.tsx), opened from the column or by its key.
//
// A press is drawn at once and written by itself (../_actions/rules.ts, one mechanic's params, or a preset whole). The room
// is read again after the write; the press stays drawn until the read carries the write's stamp. A press the store refuses
// is taken back, with its words. Beside each mechanic, what the game already holds for it: the flags shown, the checks.
import { useMemo, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { LevelSheet } from "@gt/ui/components/sheet/LevelSheet.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";
import { RULES } from "@gt/ui/keymap/rulesBindings";
import type { Game } from "@gt/domain/game";
import { MECHANIC_IDS, MECHANIC_TEMPLATES, MECHANICS, type GameMechanics, type MechanicId } from "@gt/domain/gameMechanics";

import { leverCounts, patched, type MechanicsPatch } from "../../../../../lib/games/mechanics.ts";
import { Locked } from "./Direct.tsx";
import { SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import { HeartFlagsOffer } from "./RulesHeart.tsx";
import { RulesParams } from "./RulesParams.tsx";
import k from "./rules.module.css";

type Drawn = { readonly m: GameMechanics | undefined; readonly until?: string };

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

const many = (n: number, one: string, more: string): string => `${n} ${n === 1 ? one : more}`;

/** What the game holds that a mechanic plays, in its words: "3 flags shown", "12 checks". */
function holds(g: Game, id: MechanicId): string {
  const n = leverCounts(g);
  switch (id) {
    case "counters":
      return many(g.flags.filter((f) => f.show !== undefined && f.about === undefined).length, "flag shown", "flags shown");
    case "trust":
      return many(g.flags.filter((f) => f.about !== undefined && f.heart === undefined).length, "trust flag", "trust flags");
    case "checks":
      return many(n.checks, "check", "checks");
    case "live":
      return many(n.live, "live screen", "live screens");
    case "flowchart":
      return many(g.screens.length, "screen", "screens");
    case "heart":
      return many(g.flags.filter((f) => f.heart !== undefined).length, "heart value", "heart values");
    case "world":
      return many(g.screens.filter((s) => s.landmark !== undefined).length, "landmark", "landmarks");
  }
}

export function RulesDesk() {
  const { m, dispatch, acts, refresh, locked } = useRoom();
  const g = m.view.game;
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [error, setError] = useState<string>();
  const [hand, setHand] = useState(0);
  // A press is shown until the room's read carries its stamp, then the read is what is drawn.
  const shown = drawn !== null && (drawn.until === undefined || g.updatedAt < drawn.until) ? drawn.m : g.mechanics;
  const off = locked !== undefined;

  const write = async (next: GameMechanics | undefined, change: { readonly patch: MechanicsPatch } | { readonly mechanics: GameMechanics }): Promise<void> => {
    const act = acts.setMechanics;
    if (off) return;
    setError(undefined);
    setDrawn({ m: next });
    const r = await act({ slug: g.slug, ...change }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
    if (!r.ok) {
      setDrawn(null);
      setError(r.error.error);
      return;
    }
    setDrawn({ m: next, until: r.value.updatedAt });
    refresh();
  };
  const turn = <K extends MechanicId>(id: K, v: NonNullable<GameMechanics[K]> | null): void => {
    const patch = { [id]: v } as MechanicsPatch;
    void write(patched(shown, patch), { patch });
  };
  const flip = (id: MechanicId): void => turn(id, shown?.[id] === undefined ? MECHANICS[id].defaults : null);
  const preset = (i: number): void => {
    const t = MECHANIC_TEMPLATES[i];
    if (t !== undefined) void write(t.mechanics, { mechanics: t.mechanics });
  };

  useKeys(RULES, {
    row: ({ index }) => setHand((h) => Math.max(0, Math.min(MECHANIC_IDS.length - 1, h + (index === 0 ? -1 : 1)))),
    switch: () => {
      const id = MECHANIC_IDS[hand];
      if (id !== undefined) flip(id);
    },
    preset: ({ index }) => (index < MECHANIC_TEMPLATES.length ? preset(index) : false),
  });

  const on = MECHANIC_IDS.filter((id) => shown?.[id] !== undefined).length;
  // The heart's and the live world's own findings (spark dating-sim WP-A) wait here beside the mechanic-off ones.
  const findings = useMemo(() => m.view.findings.filter((f) => f.kind === "mechanic-off" || /heart|ask|landmark|world/.test(f.kind)), [m.view.findings]);
  const close = (): void => dispatch({ type: "rules", open: false });
  return (
    <LevelSheet trail={[{ label: g.title, onPress: close }]} here="Rules" mode={RULES} back="Room" onClose={close}>
      <div className={k.desk} data-role="rules-desk">
        <div className={k.tools}>
          <SectionLabel variant="panel" text="Presets" />
          {MECHANIC_TEMPLATES.map((t, i) => (
            <span key={t.id} className={k.preset}>
              <Button label={t.name} size="sm" tone={same(t.mechanics, shown) ? "cyan" : "neutral"} disabled={off} onPress={() => preset(i)} {...(i < 9 ? { badge: { label: String(i + 1) } } : {})} />
              <span className={k.what}>{t.what}</span>
            </span>
          ))}
          <Locked />
        </div>
        {error !== undefined && <ErrorLine message={error} live />}
        <SectionLabel variant="panel" text="Mechanics" count={`${on} of ${MECHANIC_IDS.length} on`} />
        <ul className={k.list}>
          {MECHANIC_IDS.map((id, i) => {
            const def = MECHANICS[id];
            const params = shown?.[id];
            return (
              <li key={id} className={k.row} data-on={params === undefined ? undefined : ""} data-hand={i === hand ? "" : undefined} onFocus={() => setHand(i)}>
                <div className={k.head}>
                  <Toggle label={def.name} on={params !== undefined} name={`${def.name}: ${params === undefined ? "off" : "on"}`} onToggle={() => flip(id)} />
                  <span className={k.what}>{def.what}</span>
                  <span className={k.holds}>{holds(g, id)}</span>
                </div>
                {params !== undefined && <RulesParams name={def.name} params={params} onChange={(next) => turn(id, next as NonNullable<GameMechanics[typeof id]>)} />}
                {id === "heart" && <HeartFlagsOffer mechanics={shown} />}
              </li>
            );
          })}
        </ul>
        {findings.length > 0 && (
          <>
            <SectionLabel variant="panel" text="Waiting on a mechanic" count={findings.length} />
            {findings.slice(0, 8).map((f, n) => (
              <p key={`${f.screenId ?? ""}:${n}`} className={k.finding}>
                {f.message}
              </p>
            ))}
          </>
        )}
        <footer className={k.keys}>
          <Keycaps mode={RULES} label="Rules keys" only={{ preset: MECHANIC_TEMPLATES.slice(0, 9).map((_, i) => String(i + 1)) }} />
        </footer>
      </div>
    </LevelSheet>
  );
}
