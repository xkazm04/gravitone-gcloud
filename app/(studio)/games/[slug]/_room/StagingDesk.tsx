"use client";

// THE STAGING DESK (spark game-engine WP-E): an act staged in one sitting, screen after screen, from the keyboard. The screen plays on
// the left as the player draws it (./StagePreview.tsx); its staging, its location's and its lines' are rows on the right,
// every value in sight; the act runs along the foot with what each screen has of its own, so two loud screens side by side
// are seen side by side. It stands over the room and not in a department: the inspector beside the stage has no room for
// the picture, and staging is judged by looking.
//
// A press is drawn at once and written by itself (lib/games/staging.ts, one field, one write). The room is read again when
// the presses pause, not after each: the read is the whole game. A press the store refuses is taken back, with its words.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { LevelSheet } from "@gt/ui/components/sheet/LevelSheet.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";
import { STAGING } from "@gt/ui/keymap/stagingBindings";
import { NARRATOR, type Screen } from "@gt/domain/game";
import { LINE_BEATS } from "@gt/domain/gameStaging";

import { Locked } from "./Direct.tsx";
import { LineGate, Picture, SectionLabel } from "./Parts.tsx";
import { poseOf } from "./model.ts";
import { useRoom } from "./RoomContext.tsx";
import { StagePreview, type Fired } from "./StagePreview.tsx";
import { StagingRow } from "./StagingRow.tsx";
import { deskOrder, lineRows, overlaid, placeRows, screenRows, stagedWords, unsettled, type Pending, type Row } from "./stagingRows.ts";
import { TracksPanel } from "./TracksPanel.tsx";
import { roman } from "./words.ts";
import k from "./staging.module.css";

const REREAD_MS = 700;

export function StagingDesk() {
  const { m, s } = useRoom();
  const screen = m.screen.get(s.sel) ?? m.screen.get(m.start);
  return screen === undefined ? null : <Desk screen={screen} />;
}

function Desk({ screen }: { readonly screen: Screen }) {
  const { m, dispatch, select, acts, refresh, locked, picture } = useRoom();
  const view = m.view;
  const slug = view.game.slug;
  const [presses, setPresses] = useState<readonly Pending[]>([]);
  const [error, setError] = useState<string>();
  const [hand, setHand] = useState(0);
  const [again, setAgain] = useState(0);
  const [fired, setFired] = useState<Fired>({ n: 0 });
  const [tracks, setTracks] = useState(false);
  const next = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { game, owned } = useMemo(() => overlaid(view.game, view.owned, unsettled(presses, view.game.updatedAt)), [view, presses]);

  const reread = useCallback((): void => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      refresh();
    }, REREAD_MS);
  }, [refresh]);
  // Closed inside the pause, the room still reads what was written.
  useEffect(
    () => () => {
      if (timer.current === undefined) return;
      clearTimeout(timer.current);
      refresh();
    },
    [refresh],
  );

  const write = async (spot: Row["spot"], value?: string | null): Promise<void> => {
    if (locked !== undefined) return;
    const n = (next.current += 1);
    setError(undefined);
    setPresses((ps) => [...unsettled(ps, view.game.updatedAt), { n, spot, ...(value === undefined ? {} : { value }) }]);
    const r = await (value === undefined ? acts.handBack({ slug, spot }) : acts.stage({ slug, spot, value })).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
    if (!r.ok) {
      setPresses((ps) => ps.filter((p) => p.n !== n));
      setError(r.error.error);
      return;
    }
    const until = r.value.updatedAt;
    setPresses((ps) => ps.map((p) => (p.n === n ? { ...p, until } : p)));
    reread();
  };

  const id = screen.id;
  const sc = game.screens.find((x) => x.id === id) ?? screen;
  const act = m.room.get(id)?.act ?? 1;
  const order = useMemo(() => deskOrder(m.depthOrder, (x) => m.room.get(x)?.act ?? 1), [m]);
  const strip = order.filter((x) => m.room.get(x)?.act === act);
  const here = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    // A block, not an expression: a browser may answer a promise here, which React would call as the clean-up.
    here.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [id]);

  const mine = screenRows(game, sc, owned);
  const place = placeRows(game, sc.locationId, owned);
  const lines = sc.lines.map((l) => ({ line: l, rows: lineRows(game, sc, l, owned) }));
  const rows: readonly Row[] = [...mine, ...place, ...lines.flatMap((x) => x.rows)];
  const at = Math.min(hand, rows.length - 1);
  const inHand = rows[at];
  const held = inHand?.spot.on === "line" ? inHand.spot.id : undefined;
  const line = sc.lines.find((l) => l.id === held);
  const pose = line === undefined || line.roleId === NARRATOR ? undefined : poseOf(game, line);

  const set = (r: Row, value: string | null): void => {
    if (locked !== undefined) return;
    void write(r.spot, value);
    if (r.spot.on === "screen" && r.spot.field === "enter") setAgain((n) => n + 1);
    const beat = r.spot.field === "beat" ? LINE_BEATS.find((b) => b === value) : undefined;
    if (beat !== undefined) setFired((f) => ({ n: f.n + 1, beat }));
  };
  const go = (to: string | undefined): void => {
    if (to === undefined) return;
    setFired({ n: 0 });
    // A row of the screen or its location stays in hand from one screen to the next; a line's is the first line's.
    if (at >= mine.length + place.length) setHand(mine.length + place.length);
    select(to, "reveal");
  };
  const firstOf = (lineId: string): number => rows.findIndex((r) => r.spot.on === "line" && r.spot.id === lineId);
  useDeskKeys({
    screen: (d) => go(order[order.indexOf(id) + d]),
    row: (d) => setHand(Math.max(0, Math.min(rows.length - 1, at + d))),
    set: (i) => {
      const o = inHand?.options[i];
      if (inHand !== undefined && o !== undefined) set(inHand, o.value);
    },
    clear: () => inHand?.none !== undefined && set(inHand, null),
    line: () => {
      const n = sc.lines.findIndex((l) => l.id === held);
      const to = sc.lines[(n + 1) % Math.max(1, sc.lines.length)];
      if (to !== undefined) setHand(firstOf(to.id));
    },
    again: () => setAgain((n) => n + 1),
    back: () => inHand?.owned === true && void write(inHand.spot),
    tracks: () => setTracks((t) => !t),
    owned: inHand?.owned === true,
  });
  const facts = new Set(inHand?.owned === true ? ["owned"] : []);
  const rowActs = { set, handBack: (r: Row) => void write(r.spot), locked: locked !== undefined };
  const drawn = (rows_: readonly Row[], name: string, from: number, roleId?: string) =>
    rows_.map((r, i) => (
      <StagingRow
        key={r.key}
        row={r}
        name={name}
        on={from + i === at}
        acts={rowActs}
        onHand={() => setHand(from + i)}
        {...(r.spot.field === "pose" && roleId !== undefined
          ? {
              face: (v: string) => {
                const p = view.portraits[roleId]?.find((x) => x.pose === v);
                return p === undefined ? <i className={k.undrawn} role="img" aria-label="not drawn" /> : <Picture pic={p.picture} width={320} alt="" className={k.poseFace} />;
              },
            }
          : {})}
      />
    ));
  const close = (): void => dispatch({ type: "desk", open: false });
  const places = game.screens.filter((x) => x.locationId === sc.locationId).length;
  return (
    <LevelSheet trail={[{ label: view.game.title, onPress: close }, { label: `Act ${roman(act)}`, onPress: close }]} here={`${id} ${sc.title}`} mode={STAGING} back="Room" onClose={close}>
      <div className={k.desk} data-role="staging-desk">
        <div className={k.main}>
          <div className={k.left}>
            <StagePreview game={game} screen={sc} again={again} fired={fired} />
            {line === undefined ? (
              <p className={k.happens}>{sc.happens}</p>
            ) : (
              <div className={k.spoken} data-role="line-in-hand">
                {pose?.plays !== undefined && <Picture pic={view.portraits[line.roleId]?.find((x) => x.pose === pose.plays)?.picture} width={320} alt={`${m.roleName(line.roleId)}, ${pose.plays}`} className={k.portrait} />}
                <div>
                  <span className={k.speaker}>
                    {m.roleName(line.roleId)}
                    {pose !== undefined && ` · ${pose.pose}`}
                  </span>
                  {pose?.missing !== undefined && <span className={k.missing}>{pose.missing}</span>}
                  <p className={k.words}>{line.text}</p>
                  <LineGate line={line} />
                </div>
              </div>
            )}
          </div>
          <div className={k.right}>
            <div className={k.tools}>
              <Button label="play the way in" size="sm" shortcut={{ mode: STAGING, verb: "again" }} onPress={() => setAgain((n) => n + 1)} />
              <Button label={tracks ? "staging" : `tracks ${game.tracks?.length ?? 0}`} size="sm" shortcut={{ mode: STAGING, verb: "tracks" }} onPress={() => setTracks((t) => !t)} />
              <Locked />
            </div>
            {error !== undefined && <ErrorLine message={error} live />}
            {tracks ? (
              <TracksPanel />
            ) : (
              <div className={k.rows}>
                <SectionLabel variant="panel" text="This screen" />
                {drawn(mine, id, 0)}
                <SectionLabel variant="panel" text={m.locationName(sc.locationId)} count={`${places} ${places === 1 ? "screen" : "screens"}`} />
                {drawn(place, m.locationName(sc.locationId), mine.length)}
                <SectionLabel variant="panel" text="Lines" count={sc.lines.length} />
                {lines.map((x) => (
                  <div key={x.line.id} className={k.line} data-on={x.line.id === held ? "" : undefined}>
                    <p className={k.lineText}>
                      <b>{m.roleName(x.line.roleId)}</b> {x.line.text}
                    </p>
                    {drawn(x.rows, `line ${x.line.id}`, firstOf(x.line.id), x.line.roleId)}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className={k.strip} role="group" aria-label={`Act ${roman(act)}`}>
          {strip.map((x) => {
            const t = game.screens.find((y) => y.id === x);
            const words = t === undefined ? [] : stagedWords(game, t);
            return (
              <button key={x} ref={x === id ? here : undefined} type="button" className={k.shot} aria-current={x === id ? "true" : undefined} aria-label={`${x} ${t?.title ?? ""}${words.length === 0 ? "" : `, ${words.join(", ")}`}`} onClick={() => go(x)}>
                <Picture pic={picture(x)} width={320} alt="" className={k.shotPic} />
                <span className={k.shotId}>{x}</span>
                <span className={k.shotWords}>{words.join(" · ")}</span>
              </button>
            );
          })}
        </div>
        <footer className={k.keys}>
          <Keycaps mode={STAGING} label="Staging keys" facts={facts} />
        </footer>
      </div>
    </LevelSheet>
  );
}

type DeskKeys = { readonly screen: (d: 1 | -1) => void; readonly row: (d: 1 | -1) => void; readonly set: (i: number) => void; readonly clear: () => unknown; readonly line: () => void; readonly again: () => void; readonly back: () => unknown; readonly tracks: () => void; readonly owned: boolean };
const dir = (index: number): 1 | -1 => (index === 0 ? -1 : 1);

function useDeskKeys(d: DeskKeys): void {
  useKeys(
    STAGING,
    {
      screen: ({ index }) => d.screen(dir(index)),
      row: ({ index }) => d.row(dir(index)),
      set: ({ index }) => d.set(index),
      clear: () => void d.clear(),
      line: d.line,
      again: d.again,
      back: () => void d.back(),
      tracks: d.tracks,
    },
    { facts: d.owned ? ["owned"] : [] },
  );
}
