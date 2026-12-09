"use client";

// THE REVISIONS SHEET (tiger games-making C2): every write the game kept a row for (lib/games/history.ts), newest first -
// who wrote it, what it changed in a few words, the findings before and after - with a Tally per kind of writer. The row in
// hand opens in story words (@gt/domain/gameDiff, read from the server: the history never reaches the client whole), and
// one press reverts it (../_actions/revisions.ts, the owner's; refused per screen a later row touched, and the revert is a
// row of its own). It stands over the room as the Rules desk does, loaded only when opened (next/dynamic in ./Room.tsx).
//
// The acts arrive as props rather than through the room's RoomActs, so the sheet carries no edit to the room's shell
// beyond its mount.
import { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import type { Tone } from "@gt/ui/components/chip/tone.ts";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { LevelSheet } from "@gt/ui/components/sheet/LevelSheet.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";
import { REVISIONS } from "@gt/ui/keymap/revisionsBindings";
import { applyCut, type Cut } from "@gt/domain/gameCut";
import type { DiffKind } from "@gt/domain/gameDiff";
import { REV_KINDS, type RevKind } from "@gt/domain/gameRevision";

import type { RevisionRow } from "../../../../../lib/games/revisions.ts";
import type { ActionResult } from "../../../../_server/actionCore.ts";
import type { RevisionCutInput } from "../_actions/audition.ts";
import type { RevertAnswer, RevertInput, RevisionDiffAnswer, RevisionDiffInput, RevisionsInput } from "../_actions/revisions.ts";
import { AsIfPlay } from "./AsIfPlay.tsx";
import { SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import v from "./revisions.module.css";

type Act<I, T> = (input: I) => Promise<ActionResult<T>>;

export type RevisionsActs = {
  readonly read: Act<RevisionsInput, readonly RevisionRow[]>;
  readonly diff: Act<RevisionDiffInput, RevisionDiffAnswer>;
  readonly revert: Act<RevertInput, RevertAnswer>;
  /** tiger S1: the row as a cut to play and flip (../_actions/audition.ts); without it no Play is drawn. */
  readonly cut?: Act<RevisionCutInput, Cut>;
};

const KIND_TONE: Readonly<Record<RevKind, Tone>> = { owner: "emerald", agent: "violet", job: "cyan", import: "amber" };
const MARK_TONE: Readonly<Record<DiffKind, Tone>> = { added: "emerald", removed: "rose", retarget: "cyan", condition: "amber", writes: "violet", line: "neutral", choice: "neutral", field: "neutral" };

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

const failed = (e: unknown): { readonly ok: false; readonly error: { readonly error: string } } => ({ ok: false, error: { error: e instanceof Error ? e.message : String(e) } });

export function Revisions({ acts, onClose }: { readonly acts: RevisionsActs; readonly onClose: () => void }) {
  const { m, refresh, locked, select } = useRoom();
  const g = m.view.game;
  const [rows, setRows] = useState<readonly RevisionRow[] | undefined>();
  const [hand, setHand] = useState(0);
  const [open, setOpen] = useState<RevisionDiffAnswer | undefined>();
  const [done, setDone] = useState<RevertAnswer & { readonly n: number }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [cut, setCut] = useState<Cut>();

  // Read again whenever the game's stamp moves: a revert, or any other write landing while the sheet is open.
  useEffect(() => {
    let live = true;
    void acts
      .read({ slug: g.slug })
      .catch(failed)
      .then((r) => {
        if (!live) return;
        if (r.ok) setRows(r.value);
        else setError(r.error.error);
      });
    return () => {
      live = false;
    };
  }, [acts, g.slug, g.updatedAt]);

  const tallies = useMemo(() => REV_KINDS.map((k) => ({ k, n: (rows ?? []).filter((r) => r.by?.kind === k).length })), [rows]);
  const row = rows?.[hand];

  const show = useCallback(
    async (r: RevisionRow | undefined): Promise<void> => {
      if (r === undefined || r.created === true) return;
      setError(undefined);
      const d = await acts.diff({ slug: g.slug, n: r.n }).catch(failed);
      if (d.ok) setOpen(d.value);
      else setError(d.error.error);
    },
    [acts, g.slug],
  );

  const revert = async (r: RevisionRow | undefined): Promise<void> => {
    if (r === undefined || r.created === true || locked !== undefined || busy) return;
    setBusy(true);
    setError(undefined);
    const a = await acts.revert({ slug: g.slug, n: r.n, expectUpdatedAt: g.updatedAt }).catch(failed);
    setBusy(false);
    if (!a.ok) {
      setError(a.error.error);
      return;
    }
    setDone({ ...a.value, n: r.n });
    setOpen(undefined);
    setHand(0);
    refresh();
  };

  const playCut = async (r: RevisionRow): Promise<void> => {
    if (acts.cut === undefined) return;
    setError(undefined);
    const c = await acts.cut({ slug: g.slug, n: r.n }).catch(failed);
    if (c.ok) setCut(c.value);
    else setError(c.error.error);
  };
  const played = useMemo(() => (cut === undefined ? undefined : { before: applyCut(g, cut, "before"), after: applyCut(g, cut, "after"), from: cut.screens.find((s) => s.after !== undefined)?.id ?? cut.screens[0]?.id ?? g.start ?? "" }), [g, cut]);

  useKeys(REVISIONS, {
    row: ({ index }) => setHand((h) => Math.max(0, Math.min((rows?.length ?? 1) - 1, h + (index === 0 ? -1 : 1)))),
    open: () => void show(row),
    revert: () => void revert(row),
  });

  return (
    <LevelSheet trail={[{ label: g.title, onPress: onClose }]} here="Revisions" mode={REVISIONS} back="Room" onClose={onClose}>
      <div className={v.sheet} data-role="revisions">
        <div className={v.tallies}>
          <Tally value={rows?.length ?? 0} label="revisions" />
          {tallies.map(({ k, n }) => (
            <Chip key={k} label={k} value={n} tone={KIND_TONE[k]} casing="lower" dot />
          ))}
        </div>
        {error !== undefined && <ErrorLine message={error} live />}
        {done !== undefined && (
          <div className={v.done} role="status">
            <Chip label={`reverted #${done.n}`} tone="emerald" casing="lower" />
            {done.refused.map((x) => (
              <Chip key={x} label="held" value={x} tone="amber" casing="lower" />
            ))}
            {Object.entries(done.renamed).map(([a, b]) => (
              <Chip key={a} label={a} value={`→ ${b}`} casing="lower" />
            ))}
            {(done.back ?? []).map((x) => (
              <Chip key={x} label="kept for owner" value={x} casing="lower" />
            ))}
          </div>
        )}
        <ol className={v.list}>
          {(rows ?? []).map((r, i) => (
            <li key={r.n} className={v.row} data-hand={i === hand ? "" : undefined} data-open={open?.n === r.n ? "" : undefined}>
              <button type="button" className={v.head} onClick={() => (setHand(i), void show(r))} aria-expanded={open?.n === r.n} disabled={r.created === true}>
                <span className={v.n}>#{r.n}</span>
                {r.by === undefined ? <Chip label="unnamed" casing="lower" ghost /> : <Chip label={r.by.kind} value={r.by.act} tone={KIND_TONE[r.by.kind]} casing="lower" />}
                <span className={v.words}>{r.words}</span>
                {r.folded !== undefined && <Tally value={r.folded} label="folded" />}
                <span className={v.findings} aria-label={`findings ${r.findings.before} to ${r.findings.after}`}>
                  {r.findings.before}→{r.findings.after}
                </span>
                <time className={v.at} dateTime={r.at}>
                  {when(r.at)}
                </time>
              </button>
              {open?.n === r.n && (
                <div className={v.diff}>
                  {open.screens.map((s) => (
                    <section key={s.id} className={v.screen} aria-label={`${s.id} ${s.change}`}>
                      <header className={v.screenHead}>
                        <button type="button" className={v.screenId} onClick={() => select(s.id)}>
                          {s.id}
                        </button>
                        <span className={v.title}>{s.title}</span>
                        <Chip label={s.change} tone={s.change === "added" ? "emerald" : s.change === "removed" ? "rose" : "neutral"} casing="lower" />
                      </header>
                      <ul className={v.marks}>
                        {s.marks.map((k, j) => (
                          <li key={j} className={v.mark}>
                            <Chip label={k.kind} tone={MARK_TONE[k.kind]} casing="lower" />
                            <span>{k.text}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                  {open.keys.length > 0 && (
                    <div className={v.keysChanged}>
                      {open.keys.map((k) => (
                        <Chip key={k} label={k} casing="lower" />
                      ))}
                    </div>
                  )}
                  <div className={v.acts}>
                    {acts.cut !== undefined && <Button label="Play" tone="cyan" size="sm" onPress={() => void playCut(r)} />}
                    <Button label="Revert" tone="rose" size="sm" shortcut={{ mode: REVISIONS, verb: "revert" }} disabled={locked !== undefined} pending={busy} onPress={() => void revert(r)} />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
        {rows !== undefined && rows.length === 0 && <SectionLabel variant="panel" text="No revisions" />}
        {played !== undefined && cut !== undefined && <AsIfPlay before={played.before} after={played.after} from={played.from} name={`#${cut.n}`} onClose={() => setCut(undefined)} />}
        <footer className={v.keys}>
          <Keycaps mode={REVISIONS} label="Revisions keys" />
        </footer>
      </div>
    </LevelSheet>
  );
}
