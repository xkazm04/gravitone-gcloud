"use client";

// THE PRODUCTION ROOM (spark games S2 WP5; contest games-story-tree-r2 C/1, the owner's pick): one game as a
// production. The agent bar on top, the head, the ribbon of the whole game, the act stage beside its inspector, the
// keys at the foot, and the production page over it all on Enter. This component holds the room's state (./state.ts)
// and its one key map (the `games` and `gamepage` rows of @gt/ui's keymap); the parts read both through the context.
// Over the floor, the Look department (S3 P0, ../_look); over everything, the player (S3 P0, ../_player), opened from a
// screen card's menu or by the room's `?play=` address.
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";

import { Keycaps } from "@gt/ui/components/keycaps/Keycaps.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";
import "@gt/ui/keymap/stagingBindings";
import "@gt/ui/keymap/rulesBindings";
import "@gt/ui/keymap/revisionsBindings";

import type { RoomView } from "../../_port/types.ts";
import type { RoomKeys } from "../_live/key.ts";
import type { RoomLive } from "../_live/types.ts";
import { LookHost } from "../_look/LookHost.tsx";
import type { OnMonitor } from "../_look/menus/source.ts";
import { shownLook, shownShells, type LookOverlay } from "../_look/overlay.ts";
import { useTarget } from "../_player/devices/useTarget.ts";
import { LazyPlayer } from "../_player/LazyPlayer.tsx";
import { useRoomPlayer } from "../_player/useRoomPlayer.ts";
import type { RoomActs } from "./acts.ts";
import { AgentBar } from "./AgentBar.tsx";
import { Feed } from "./Feed.tsx";
import { GameColumn } from "./GameColumn.tsx";
import { clampZoom } from "./geometry.ts";
import { Head } from "./Head.tsx";
import { Inspector } from "./Inspector.tsx";
import { matches, roomModel } from "./model.ts";
import { ProductionPage } from "./ProductionPage.tsx";
import { Ribbon } from "./Ribbon.tsx";
import { LiveProvider, RoomProvider, type RoomCtx, type StageCommands } from "./RoomContext.tsx";
import { Stage } from "./Stage.tsx";
import { useSteady } from "./steady.ts";
import { hashToWrite, initialState, LENSES, roomReducer, screenOfHash, type RoomAction } from "./state.ts";
import { viewStore } from "./viewStore.ts";
import { roman } from "./words.ts";
import r from "./room.module.css";

// The desk, the player's stage it previews on and its sound load when it is opened.
const StagingDesk = dynamic(() => import("./StagingDesk.tsx").then((x) => x.StagingDesk), { ssr: false });
// The game's mechanics (spark game-mechanics WP-5), loaded when opened.
const RulesDesk = dynamic(() => import("./RulesDesk.tsx").then((x) => x.RulesDesk), { ssr: false });
// Her heart, the beats, the world, the runs and the trials (spark dating-sim WP-E), loaded when opened.
const HeartDesk = dynamic(() => import("./HeartDesk.tsx").then((x) => x.HeartDesk), { ssr: false });
// The owner's pen on a screen's ways (tiger C4), loaded when opened.
const WaysDesk = dynamic(() => import("./WaysDesk.tsx").then((x) => x.WaysDesk), { ssr: false });
const Revisions = dynamic(() => import("./Revisions.tsx").then((x) => x.Revisions), { ssr: false });

const ZOOM_KEY = "gt.games.room.z";

export type RoomProps = {
  readonly view: RoomView;
  readonly live: RoomLive;
  readonly keys: RoomKeys;
  readonly acts: RoomActs;
  /** Open the player on this screen as the room opens (the `?play=` address). */
  readonly playFrom?: string;
};

export function Room({ view: viewRead, live: liveRead, keys, acts: roomActs, playFrom }: RoomProps) {
  const router = useRouter();
  // A re-read whose content is unchanged keeps the objects held (./steady.ts): the model, the ribbon and the stage
  // are rebuilt only when the game moved, and the live read reaches only the parts that draw it (LiveProvider).
  const view = useSteady(viewRead, keys.view);
  const liveNow = useSteady(liveRead, keys.live);
  const refresh = useCallback(() => router.refresh(), [router]);
  const m = useMemo(() => roomModel(view), [view]);
  const [s, raw] = useReducer(roomReducer, undefined, () => initialState(m.start, 1));
  const live = useRef(s);
  useEffect(() => {
    live.current = s;
  });
  const cmds = useRef<StageCommands | null>(null);
  const stage = useMemo<StageCommands>(() => ({ toBeat: (d, sm) => cmds.current?.toBeat(d, sm), centre: (id, sm) => cmds.current?.centre(id, sm), reveal: (id) => cmds.current?.reveal(id) }), []);
  const views = useMemo(() => viewStore(), []);
  const findRef = useRef<HTMLInputElement | null>(null);
  const [hereAct, setHereAct] = useState(1);

  const select = useCallback(
    (id: string, how: "centre" | "reveal" = "reveal"): void => {
      if (!m.screen.has(id)) return;
      raw({ type: "select", id });
      if (how === "centre") stage.centre(id, true);
      else stage.reveal(id);
    },
    [m, stage],
  );

  // The dispatcher the parts use: a filter that leaves the screen in hand outside it moves to its first match; a
  // walk on the production page keeps the stage under it on the same screen.
  const dispatch = useCallback(
    (a: RoomAction): void => {
      const now = live.current;
      raw(a);
      if (a.type === "filter" && a.filter !== null) {
        const off = now.filter?.kind === a.filter.kind && now.filter.id === a.filter.id;
        if (!off && !matches(m, a.filter, now.sel)) {
          const at = m.depthOrder.indexOf(now.sel);
          const f = a.filter;
          const next = m.depthOrder.find((id, k) => k > at && matches(m, f, id)) ?? m.depthOrder.find((id) => matches(m, f, id));
          if (next !== undefined) select(next, "centre");
        }
      }
      if (a.type === "go" || a.type === "open") stage.reveal(a.id);
      if (a.type === "trail") {
        const id = now.hist[a.at];
        if (id !== undefined) stage.reveal(id);
      }
      if (a.type === "close") stage.centre(now.sel, false);
    },
    [m, select, stage],
  );

  // The URL hash is the screen in hand: selected before the first paint (the composer and the directions name it, not
  // the start), centred once the page is live, re-read on every hashchange, written on each pick - never before the
  // hash's own screen is selected (state.ts hashToWrite).
  const pending = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const id = screenOfHash(window.location.hash, (x) => m.screen.has(x));
    if (id !== undefined && id !== live.current.sel) {
      pending.current = id;
      raw({ type: "select", id });
    }
  }, [m]);
  useEffect(() => {
    const read = (): void => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (m.screen.has(id) && id !== live.current.sel) select(id, "centre");
      else if (m.screen.has(id)) stage.centre(id, false);
      else if (id === "") stage.centre(live.current.sel, false);
    };
    queueMicrotask(read);
    try {
      const z = Number(window.localStorage.getItem(ZOOM_KEY));
      if (z >= 0.6 && z <= 1.45 && clampZoom(z) !== live.current.z) queueMicrotask(() => raw({ type: "scale", z }));
    } catch {
      // drop: storage off, the default scale
    }
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [m, select, stage]);
  useEffect(() => {
    const next = hashToWrite(window.location.hash, s.sel, pending.current);
    if (pending.current === s.sel) pending.current = undefined;
    if (next !== null) window.history.replaceState(null, "", next);
  }, [s.sel]);
  useEffect(() => {
    try {
      window.localStorage.setItem(ZOOM_KEY, String(s.z));
    } catch {
      // drop: storage off, the scale lasts this visit
    }
  }, [s.z]);

  const player = useRoomPlayer(view.game.slug, playFrom, select);
  // An owner's look act drawn before the store answers it (../_look/overlay.ts): the desk and the player read one look.
  const [overlay, setOverlay] = useState<LookOverlay | null>(null);
  const look = shownLook(view.look, view.game.updatedAt, overlay);
  const shells = shownShells(view.shells, view.game.updatedAt, overlay);
  const played = useMemo(() => (look === view.look && shells === view.shells ? view : { ...view, look, shells }), [view, look, shells]);
  const [onMenu, setOnMenu] = useState<OnMonitor>();
  // The device the player and the Look monitor stand on, one for both, remembered across visits.
  const target = useTarget();

  const zoom = useCallback((dir: 1 | -1): void => dispatch({ type: "zoom", dir }), [dispatch]);
  const jumpAct = useCallback(
    (act: number): void => {
      const a = m.view.acts.find((x) => x.act === act);
      if (a !== undefined) select(a.first, "centre");
    },
    [m, select],
  );

  const stepAlong = (dir: 1 | -1): void => {
    const b = m.beat.get(s.sel) ?? 0;
    let cand: readonly string[] = dir > 0 ? (m.out.get(s.sel) ?? []) : (m.inbound.get(s.sel) ?? []).map((e) => e.from);
    if (cand.length === 0) cand = m.cols[b + dir] ?? [];
    const off = (id: string): number => (m.row.get(id) ?? 0) - ((m.cols[m.beat.get(id) ?? 0]?.length ?? 1) - 1) / 2;
    const mine = off(s.sel);
    const best = [...cand].sort((x, y) => Math.abs(off(x) - mine) - Math.abs(off(y) - mine))[0];
    if (best !== undefined) select(best);
  };
  const stepMatch = (dir: 1 | -1): void => {
    const f = s.filter;
    if (f === null) return;
    const all = m.depthOrder.filter((id) => matches(m, f, id));
    const k = m.depthOrder.indexOf(s.sel);
    const next = dir > 0 ? (all.find((id) => m.depthOrder.indexOf(id) > k) ?? all[0]) : ([...all].reverse().find((id) => m.depthOrder.indexOf(id) < k) ?? all[all.length - 1]);
    if (next !== undefined) select(next, "centre");
  };
  useKeys(
    "games",
    {
      along: ({ index }) => stepAlong(index === 0 ? -1 : 1),
      branch: ({ index }) => {
        const b = m.beat.get(s.sel) ?? 0;
        const n = m.cols[b]?.[(m.row.get(s.sel) ?? 0) + (index === 0 ? -1 : 1)];
        if (n !== undefined) select(n);
      },
      open: () => dispatch({ type: "open", id: s.sel }),
      stage: () => dispatch({ type: "desk", open: true }),
      rules: () => dispatch({ type: "rules", open: true }),
      revisions: () => dispatch({ type: "revs", open: true }),
      ways: () => dispatch({ type: "ways", open: true }),
      act: ({ index }) => (m.view.acts.some((a) => a.act === index + 1) ? jumpAct(index + 1) : false),
      lens: ({ index }) => {
        const lens = LENSES[index];
        if (lens !== undefined) dispatch({ type: "lens", lens });
      },
      find: () => {
        findRef.current?.focus();
        findRef.current?.select();
      },
      scale: ({ index }) => dispatch({ type: "zoom", dir: index % 2 === 0 ? -1 : 1 }),
      start: () => select(m.start, "centre"),
      clear: () => dispatch({ type: "filter", filter: null }),
      match: ({ index }) => stepMatch(index === 0 ? -1 : 1),
    },
    { facts: s.filter === null ? [] : ["filter"], enabled: !s.page && !s.desk && !s.rules && !s.heart && !s.revs && !s.ways },
  );

  const picture = useCallback((id: string) => m.room.get(id)?.picture, [m]);
  const plate = useCallback((id: string) => view.plates[id], [view]);
  const sheet = useCallback((id: string) => view.sheets[id], [view]);
  const locked = view.readOnly === undefined ? undefined : (view.readOnly.ownerName ?? view.readOnly.owner);
  const elsewhere = locked === undefined ? "not on this device" : `drawn on ${locked}`;
  const ctx = useMemo<RoomCtx>(
    () => ({ m, s, dispatch, stage, select, picture, plate, sheet, elsewhere, acts: roomActs, refresh, play: player.open, ...(locked === undefined ? {} : { locked }) }),
    [m, s, dispatch, stage, select, picture, plate, sheet, elsewhere, roomActs, refresh, player.open, locked],
  );
  const sel = m.screen.has(s.sel) ? s.sel : m.start;
  const acts = m.view.acts.map((a) => String(a.act)).filter((k) => k.length === 1);
  return (
    <RoomProvider value={ctx}>
      <LiveProvider value={liveNow}>
        <Feed />
        <div className={r.desk}>
          <GameColumn hereAct={hereAct} onAct={jumpAct} />
          <div className={r.room}>
            <AgentBar on={onMenu} />
            <Head findRef={findRef} onZoom={zoom} />
            <Ribbon view={views} hereAct={hereAct} onAct={jumpAct} />
            <div className={r.floor}>
              <Stage view={views} cmdsRef={cmds} onHere={setHereAct} />
              <Inspector />
              {s.lens === "look" && <LookHost look={look} shells={shells} overlay={overlay} onOverlay={setOverlay} target={target} onMenu={setOnMenu} />}
            </div>
            <footer className={r.keys}>
              <Keycaps mode="games" label="Room keys" facts={new Set(s.filter === null ? [] : ["filter"])} only={{ act: acts }} />
              <span className={r.where}>
                {sel} · act {roman(m.room.get(sel)?.act ?? 1)} · beat {(m.beat.get(sel) ?? 0) + 1} of {m.maxBeat + 1}
              </span>
            </footer>
            {s.page && <ProductionPage onAct={jumpAct} />}
            {s.desk && <StagingDesk />}
            {s.rules && <RulesDesk />}
            {s.heart && <HeartDesk />}
            {s.ways && <WaysDesk acts={roomActs.ways} onClose={() => dispatch({ type: "ways", open: false })} />}
            {s.revs && <Revisions acts={{ read: roomActs.revisions, diff: roomActs.revisionDiff, revert: roomActs.revertRevision, ...(roomActs.revisionCut === undefined ? {} : { cut: roomActs.revisionCut }) }} onClose={() => dispatch({ type: "revs", open: false })} />}
            {player.from !== null && <LazyPlayer view={played} from={player.from} walk={player.walk} target={target} readShell={roomActs.readShell} keepWalk={roomActs.keepWalk} live={roomActs.live} pin={roomActs.pin} worldActs={{ world: roomActs.play?.world, paint: roomActs.play?.paint, runs: roomActs.heart?.runs }} onKept={refresh} onExit={player.exit} />}
          </div>
        </div>
      </LiveProvider>
    </RoomProvider>
  );
}
