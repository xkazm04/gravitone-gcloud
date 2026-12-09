"use client";

// THE WAYS DESK (tiger C4): the owner's pen on a screen's ways on and its lines' conditions, over the room as the staging desk
// is (./StagingDesk.tsx), loaded when opened. The rows are the screen's ways (drawn as ChoiceRow draws them, ./Parts.tsx) and its
// lines; the one in hand opens in the editor (./WayEditor.tsx). Whatever the editor says is one edit
// (@gt/domain/gameWays), played as if kept first (./WaysCheck.tsx); Keep is pressed against the game that check read, so a write
// in between is a conflict, never a silent overwrite. A kept field is the owner's (owner's chip) until it is handed back.
import { useEffect, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { LevelSheet } from "@gt/ui/components/sheet/LevelSheet.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";
import { WAYS } from "@gt/ui/keymap/waysBindings";
import { NARRATOR, type Screen } from "@gt/domain/game";
import { waysInto, type WayEdit } from "@gt/domain/gameWays";

import { Locked } from "./Direct.tsx";
import { CondChip, SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import { WayEditor } from "./WayEditor.tsx";
import { WaysCheck, type Checked } from "./WaysCheck.tsx";
import type { WaysActs } from "./waysActs.ts";
import { editOf, formOf, handKey, handsOf, marksOn, type Form, type Hand } from "./waysForm.ts";
import { roman } from "./words.ts";
import k from "./ways.module.css";

/** The pause after the last change before the as-if check runs: a search is a second or more on a large game. */
const SETTLE_MS = 450;

const failed = (e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } });

/** `onClose` is the room's: the desk's open flag is the room's state. */
export function WaysDesk({ acts, onClose }: { readonly acts: WaysActs; readonly onClose: () => void }) {
  const { m, s } = useRoom();
  const screen = m.screen.get(s.sel) ?? m.screen.get(m.start);
  return screen === undefined ? null : <Desk key={screen.id} screen={screen} acts={acts} close={onClose} />;
}

function Desk({ screen, acts, close }: { readonly screen: Screen; readonly acts: WaysActs; readonly close: () => void }) {
  const { m, select, refresh, locked } = useRoom();
  const g = m.view.game;
  const slug = g.slug;
  const hands = handsOf(screen);
  const [at, setAt] = useState(0);
  const hand = hands[Math.min(at, hands.length - 1)] as Hand;
  const hk = handKey(hand);
  const [forms, setForms] = useState<Readonly<Record<string, Form>>>({});
  const [staged, setStaged] = useState<Readonly<Record<string, WayEdit>>>({});
  const [kept, setKept] = useState<{ readonly hk: string; readonly until: string } | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const speaker = screen.lines.at(-1)?.roleId ?? screen.roleIds[0] ?? NARRATOR;
  // A kept draft stays drawn until the room's read carries its stamp; from then the read is what is drawn.
  const settled = kept !== null && kept.hk === hk && g.updatedAt >= kept.until;
  const form = (settled ? undefined : forms[hk]) ?? formOf(screen, hand, speaker);
  const edit = (settled ? undefined : staged[hk]) ?? editOf(screen, hand, form);
  const editKey = edit === undefined ? "" : JSON.stringify(edit);
  const [answer, setAnswer] = useState<{ readonly key: string; readonly c: Checked }>({ key: "", c: { status: "idle" } });
  const checked: Checked = edit === undefined ? { status: "idle" } : answer.key === editKey ? answer.c : { status: "pending" };

  useEffect(() => {
    if (edit === undefined) return;
    const t = setTimeout(() => {
      void acts
        .asIf({ slug, edit })
        .catch(failed)
        .then((r) => setAnswer({ key: editKey, c: r.ok ? { status: "done", a: r.value } : { status: "error", message: r.error.error } }));
    }, SETTLE_MS);
    return () => clearTimeout(t);
    // The edit is read through its key: a new object with the same content is the same edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey, slug, acts]);

  const done = checked.status === "done" ? checked.a : undefined;
  const ready = edit !== undefined && done !== undefined && locked === undefined && !busy;
  const way = hand.kind === "way" ? screen.choices.find((c) => c.id === hand.id) : undefined;
  const join = way !== undefined && waysInto(g, way.to) >= 2;
  const marks = marksOn(m.view.owned, screen.id, hand);

  const keep = async (): Promise<void> => {
    if (!ready || edit === undefined || done === undefined) return;
    setBusy(true);
    setError(undefined);
    const r = await acts.keep({ slug, edit, expectUpdatedAt: done.updatedAt }).catch(failed);
    setBusy(false);
    if (!r.ok) {
      setError(r.error.error);
      return;
    }
    setKept({ hk, until: r.value.updatedAt });
    refresh();
  };
  const handBack = async (): Promise<void> => {
    if (marks.length === 0 || locked !== undefined) return;
    setError(undefined);
    const r = await acts.handBack({ slug, keys: [...marks] }).catch(failed);
    if (!r.ok) setError(r.error.error);
    else refresh();
  };
  /** A new draft of the row in hand: a kept one before it is no longer drawn in its place. */
  const fresh = (): void => setKept((x) => (x?.hk === hk ? null : x));
  const stage = (e: WayEdit): void => {
    fresh();
    setStaged((x) => ({ ...x, [hk]: e }));
  };
  const reset = (): void => {
    fresh();
    setForms((x) => Object.fromEntries(Object.entries(x).filter(([y]) => y !== hk)));
    setStaged((x) => Object.fromEntries(Object.entries(x).filter(([y]) => y !== hk)));
  };
  const order = m.depthOrder;
  const go = (d: 1 | -1): void => {
    const to = order[order.indexOf(screen.id) + d];
    if (to !== undefined) select(to, "reveal");
  };
  const facts = [...(ready ? ["ready"] : []), ...(join ? ["join"] : []), ...(way !== undefined ? ["way"] : []), ...(marks.length > 0 ? ["owned"] : [])];
  useKeys(
    WAYS,
    {
      screen: ({ index }) => go(index === 0 ? -1 : 1),
      row: ({ index }) => setAt(Math.max(0, Math.min(hands.length - 1, at + (index === 0 ? -1 : 1)))),
      keep: () => void keep(),
      add: () => setAt(screen.choices.length),
      split: () => (join && way !== undefined ? stage({ act: "split", screenId: screen.id, wayId: way.id }) : false),
      drop: () => (way !== undefined ? stage({ act: "drop", screenId: screen.id, wayId: way.id }) : false),
      back: () => void handBack(),
    },
    { facts },
  );

  const act = m.room.get(screen.id)?.act ?? 1;
  const rows = hands.map((h, i) => ({ h, i }));
  return (
    <LevelSheet trail={[{ label: g.title, onPress: close }, { label: `Act ${roman(act)}`, onPress: close }]} here={`${screen.id} ${screen.title}`} mode={WAYS} back="Room" onClose={close}>
      <div className={k.desk} data-role="ways-desk">
        <div className={k.main}>
          <div className={k.rows}>
            <SectionLabel variant="panel" text="Ways" count={screen.choices.length} />
            {rows.filter(({ h }) => h.kind === "way" || h.kind === "newWay").map(({ h, i }) => (
              <Row key={handKey(h)} screen={screen} h={h} on={i === at} owned={marksOn(m.view.owned, screen.id, h).length} onHand={() => setAt(i)} />
            ))}
            <SectionLabel variant="panel" text="Lines" count={screen.lines.length} />
            {rows.filter(({ h }) => h.kind === "line" || h.kind === "newLine").map(({ h, i }) => (
              <Row key={handKey(h)} screen={screen} h={h} on={i === at} owned={marksOn(m.view.owned, screen.id, h).length} onHand={() => setAt(i)} />
            ))}
          </div>
          <div className={k.side}>
            <div className={k.tools}>
              {join && way !== undefined && <Button label="own copy" size="sm" shortcut={{ mode: WAYS, verb: "split" }} onPress={() => stage({ act: "split", screenId: screen.id, wayId: way.id })} />}
              {way !== undefined && <Button label="drop" size="sm" tone="rose" shortcut={{ mode: WAYS, verb: "drop" }} onPress={() => stage({ act: "drop", screenId: screen.id, wayId: way.id })} />}
              {marks.length > 0 && <Button label="hand back" size="sm" tally={{ value: marks.length }} shortcut={{ mode: WAYS, verb: "back" }} onPress={() => void handBack()} />}
              {edit !== undefined && <Button label="reset" size="sm" onPress={reset} />}
              <Button label="keep" size="sm" tone="emerald" solid disabled={!ready} pending={busy || checked.status === "pending"} shortcut={{ mode: WAYS, verb: "keep" }} onPress={() => void keep()} />
              <Locked />
            </div>
            {!settled && staged[hk] !== undefined && <Chip label={staged[hk].act === "split" ? `own copy of ${way?.to ?? ""}` : `drop ${way?.id ?? ""}`} tone="amber" />}
            {form !== undefined && (settled || staged[hk] === undefined) && <WayEditor screen={screen} hand={hand} form={form} marks={marks} onForm={(f) => {
                  fresh();
                  setForms((x) => ({ ...x, [hk]: f }));
                }} />}
            {error !== undefined && <ErrorLine message={error} live />}
            <WaysCheck c={checked} />
          </div>
        </div>
        <footer className={k.keys}>
          <Keycaps mode={WAYS} label="Ways keys" facts={new Set(facts)} />
        </footer>
      </div>
    </LevelSheet>
  );
}

/** One row of the list: a way as the player sees it, a line with its condition, or a new one. */
function Row({ screen, h, on, owned, onHand }: { readonly screen: Screen; readonly h: Hand; readonly on: boolean; readonly owned: number; readonly onHand: () => void }) {
  const { m } = useRoom();
  const n = h.kind === "way" ? screen.choices.findIndex((c) => c.id === h.id) : -1;
  const c = h.kind === "way" ? screen.choices[n] : undefined;
  const l = h.kind === "line" ? screen.lines.find((x) => x.id === h.id) : undefined;
  const body =
    c !== undefined ? (
      <>
        <span className={k.no}>{n + 1}</span>
        <span className={k.rowBody}>
          <span className={k.label}>{c.label}</span>
          <span className={k.conds}>
            {c.when !== undefined && <CondChip text={m.when(c.when)} />}
            {c.once === true && <CondChip text="once" />}
            {c.closed === "hide" && <CondChip text="hidden until then" />}
            {c.closedNote !== undefined && <CondChip text={`locked: “${c.closedNote}”`} />}
            {(c.sets ?? []).map((a, i) => (
              <CondChip key={i} text={`sets: ${m.sets(a)}`} set />
            ))}
          </span>
          <span className={k.to}>
            → <b>{c.to}</b> {m.screen.get(c.to)?.title ?? ""}
          </span>
        </span>
      </>
    ) : l !== undefined ? (
      <span className={k.rowBody}>
        <span className={k.label}>
          <b>{m.roleName(l.roleId)}</b> {l.text}
        </span>
        {l.when !== undefined && (
          <span className={k.conds}>
            <CondChip text={m.when(l.when)} />
          </span>
        )}
      </span>
    ) : (
      <span className={k.add}>{h.kind === "newWay" ? "+ way" : "+ line"}</span>
    );
  return (
    <button type="button" className={k.row} data-on={on ? "" : undefined} aria-current={on ? "true" : undefined} onClick={onHand}>
      {body}
      {owned > 0 && <Chip label="owner's" value={owned} tone="cyan" casing="lower" />}
    </button>
  );
}
