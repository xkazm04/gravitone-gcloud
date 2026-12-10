"use client";

import type { HudStyle } from "@gt/domain/gameLook";
import { portraitFor } from "@gt/domain/gamePortrait";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";

import { askShown, leaving, type Said } from "../date/said.ts";
import { recallAt, speakerOf, standing } from "../game.ts";
import { withOdds } from "../hud/checks.ts";
import { countersOf, mechanicsOf, trustOf } from "../hud/counters.ts";
import { COUNTER_STRIP, Hud } from "../hud/Hud.tsx";
import { useArrival } from "../hud/useArrival.ts";
import { commandOf, repeats, type Command } from "../input/commands.ts";
import { boxOf, focusedIn, moveAmong, nearestThat, onPref, type Dir } from "../input/nav.ts";
import { followPads } from "../input/pad.ts";
import { liveFor, type LiveSeam } from "../live/seam.ts";
import type { MediaResolver } from "../media.ts";
import type { Player } from "../player.ts";
import { FILE_ITEM, pageView } from "../shell/pages.ts";
import { prefRows } from "../shell/prefs.ts";
import { formOf, readableHud, skinOf, type Device, type Faces } from "../shell/skin.ts";
import { shellSheets } from "../shells/guard.css.ts";
import { pictureOf } from "../stage/preload.ts";
import { choicesAt, strandedAt } from "../state/moves.ts";
import { HUD_MENU, type HudMenuId } from "../words.ts";
import { stillOf, type Painted } from "../world/paint.ts";
import type { PaintSeam, WorldSeam } from "../world/seam.ts";
import { Engine } from "./Engine.tsx";
import type { PlayFrame } from "./frame.ts";
import { Reveal } from "./Reveal.tsx";
import { Shadow } from "./Shadow.tsx";
import { Shell } from "./Shell.tsx";
import { Stage } from "./Stage.tsx";
import { useLife } from "./useLife.ts";

// THE PLAYER ON A PAGE (spark game-engine WP-B2): the story in the host's frame, the pages around it in the game's shell, the
// engine's own layer over both, in one box that nothing of the game leaves (`contain: strict`).
//
// KEYS are heard on this box, which holds the focus, and never on the window: what the player does not take goes on to
// whoever is around it. React hears a key pressed in a shadow root twice here - at the root's own edge and again at the
// page's - so one already answered is let pass. A pad's buttons become the same commands (../input).

export type GamePlayerProps<H extends HudStyle = HudStyle> = {
  readonly player: Player;
  readonly device: Device;
  readonly hud?: H | undefined;
  readonly faces: Faces;
  readonly media: MediaResolver;
  /** The game's stylesheet, through @gt/domain/gameShell.css already; absent = the plain shell. */
  readonly sheet?: string | undefined;
  readonly frame: PlayFrame<H>;
  /** A live moment's model turn; the studio hands it, a web build never does, and then the plain choices play. */
  readonly live?: LiveSeam | undefined;
  /** (spark dating-sim) The live world's write-ahead and late paint (../world/seam.ts); the studio hands them, as `live`. */
  readonly world?: WorldSeam | undefined;
  readonly paint?: PaintSeam | undefined;
};

/** The flowchart page (../shell/flow) loads when it is first opened; its steering comes with it, for the pad. */
let steerFlow: ((root: Element | null, c: Command) => boolean) | undefined;
const FlowPage = lazy(() =>
  import("../shell/flow/FlowPage.tsx").then((m) => {
    steerFlow = m.steerFlow;
    return { default: m.FlowPage };
  }),
);
const LiveBox = lazy(() => import("../live/LiveBox.tsx").then((m) => ({ default: m.LiveBox })));
const DateLayer = lazy(() => import("../date/DateLayer.tsx").then((m) => ({ default: m.DateLayer })));
const World = lazy(() => import("../world/World.tsx").then((m) => ({ default: m.World })));
const isHudItem = (id: string): id is HudMenuId => Object.hasOwn(HUD_MENU, id);
const BACK_CAPS: Readonly<Record<Device, string>> = { tv: "B", desktop: "Esc", phone: "" };

const BOX: CSSProperties = { position: "absolute", inset: 0, contain: "strict", containerType: "size", outline: "none", background: "#000" };
const LAYER: CSSProperties = { position: "absolute", inset: 0 };
/** How long the tools stay after the pointer last moved. */
const NEAR_MS = 2400;

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function GamePlayer<H extends HudStyle>({ player, device, hud, faces, media, sheet, frame, live, world, paint }: GamePlayerProps<H>) {
  const s = useSyncExternalStore(player.subscribe, player.snapshot, player.snapshot);
  useLife(player, media);
  const root = useRef<HTMLDivElement>(null);
  const story = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const answered = useRef<Event | null>(null);
  const byHand = useRef(false);
  const [near, setNear] = useState(0);
  const [keyed, setKeyed] = useState(false);
  const hudLayer = useRef<HTMLDivElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  /** A page a mechanic adds, open over the shell's. */
  const [opened, setOpened] = useState<{ readonly id: HudMenuId; readonly on: string } | undefined>(undefined);
  const { at: arrival, liveDone } = useArrival(s);
  const livePad = useRef<((c: Command) => boolean) | null>(null);
  /** A heart game's talk, held against its step until a way on leaves it (../date/said.ts), and a live scene's picture. */
  const [held, setHeld] = useState<Said | undefined>(undefined);
  const [painted, setPainted] = useState<Painted | undefined>(undefined);
  const { game, play, prefs, saves, unread, profile } = s;
  const page = s.stack.at(-1) ?? "title";
  const form = formOf(device);
  const over = s.ask !== undefined || s.told !== undefined;
  const mech = mechanicsOf(game);
  // Over the page it was opened from, and only that one: a page that changes under it closes it.
  const on = `${s.stack.length} ${page}`;
  const added = opened?.on === on && page !== "play" ? opened.id : undefined;
  const addedOpen = added !== undefined && !over;
  // Shown beside the pause menu, in a strip the shell gives up (../hud/Hud.tsx COUNTER_STRIP).
  const counters = useMemo(() => (page === "menu" && !over && !addedOpen ? countersOf(game, standing(game, play)?.step.flags) : []), [page, over, addedOpen, game, play]);
  const setAdded = (id: HudMenuId | undefined): void => setOpened(id === undefined ? undefined : { id, on });
  const telling = s.ready && page === "play" && !over;

  const skin = useMemo(() => skinOf(hud, faces, form, prefs), [hud, faces, form, prefs]);
  const view = useMemo(() => (page === "play" ? undefined : pageView(page, { game, media, play, saves, unread, profile, prefs })), [page, game, media, play, saves, unread, profile, prefs]);
  const sheets = useMemo(() => shellSheets(sheet), [sheet]);

  useEffect(() => {
    if (near === 0) return;
    const id = setTimeout(() => setNear(0), NEAR_MS);
    return () => clearTimeout(id);
  }, [near]);

  /* ── the story's frame ─────────────────────────────────────────────────── */

  const here = standing(game, play);
  const choices = useMemo(() => (s.replay ? [] : askShown(game, standing(game, play), withOdds(choicesAt(game, play, profile)))), [game, play, profile, s.replay]);
  const choose = (id: string): void => player.choose(...leaving(game, here, held, id));
  const speaker = here?.line === undefined ? undefined : speakerOf(game, here.line.roleId);
  // A live moment stands where its choices would, until it hands over (an outcome, turns out, or the player's own Done).
  const talk = here === undefined || here.line !== undefined || s.replay || !arrival.live || choices.length === 0 ? undefined : liveFor(game, here.screen, live);
  const talker = talk === undefined ? undefined : game.roles.find((r) => r.id === talk.roleId);
  const talking = talk !== undefined && talker !== undefined && live !== undefined;
  const ended = here !== undefined && here.line === undefined && !s.replay ? here.screen.ending : undefined;
  const sha = here === undefined ? undefined : (pictureOf(here.screen) ?? stillOf(here.screen, game.locations, painted));
  // A heart game's talk is the date scene, and its endings are her card, from the moment one is reached (its lines in her log).
  const heart = mech?.heart !== undefined && here !== undefined && !s.replay && (talking || here.screen.ending !== undefined);
  const picture = sha === undefined ? undefined : media(sha, "picture");
  const face = here?.line === undefined ? undefined : portraitFor(game.roles.find((r) => r.id === here.line?.roleId), here.line.pose);
  const portrait = face === undefined ? undefined : media(face.blobSha, "portrait");
  const drawn = useMemo(() => readableHud(hud, prefs), [hud, prefs]);
  const text = here?.line?.text;
  const recall = recallAt(game, here, choices.length);
  const said = text !== undefined ? `${speaker === undefined ? "" : `${speaker}: `}${text}` : ended !== undefined ? ended.name : choices.map((c) => `${c.key ?? ""} ${c.label}`).join(". ");

  /* ── the focus ─────────────────────────────────────────────────────────── */

  const pressable = (): readonly HTMLElement[] => [...(story.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
  // The story has the focus while it is told; where there is something to choose, the first of it, unless a hand does the
  // pointing. A tool that has the focus keeps it.
  useEffect(() => {
    if (!telling) return;
    const tool = layer.current === null ? null : focusedIn(layer.current);
    if (tool !== null && tool.isConnected) return;
    const first = byHand.current ? undefined : pressable()[0];
    (first ?? root.current)?.focus({ preventScroll: true });
  }, [telling, s.moved]);

  /* ── commands ──────────────────────────────────────────────────────────── */

  // From a lit screen of the flowchart: a new walk standing there, with flags a play-through could hold.
  const playFrom = (screenId: string): void =>
    void import("../shell/flow/playFrom.ts").then((m) => {
      const p = m.playFrom(game, screenId);
      if (p === undefined) return;
      setAdded(undefined);
      player.playFrom(p);
    });

  const take = useCallback(
    (id: string): void => {
      const at = player.page;
      if (at === "play") return;
      if ((at === "menu" || at === "title") && isHudItem(id)) return setOpened({ id, on: `${player.snapshot().stack.length} ${at}` });
      if (id !== FILE_ITEM) player.takeItem(at, id);
      else if (at === "save") download(`${player.snapshot().game.slug}-saves.json`, player.fileOut());
      else file.current?.click();
    },
    [player],
  );

  const onShell = (c: Command): boolean => {
    if (c === "back" || c === "pause") return player.close();
    const items = [...(shell.current?.querySelectorAll<HTMLElement>(".press") ?? [])];
    const inHand = shell.current?.querySelector<HTMLElement>(".item[data-in] .press");
    const held = shell.current === null ? null : focusedIn(shell.current);
    // With the focus gone from the page, as after a press beside every item, the item in hand is still the one marked.
    const now = held instanceof HTMLElement ? held : inHand;
    if (c === "take") {
      now?.click();
      return true;
    }
    if (!isDir(c)) return false;
    const at = items.findIndex((x) => x === now);
    const row = player.page === "prefs" ? prefRows(player.snapshot().prefs, game)[at] : undefined;
    if (at < 0) inHand?.focus({ preventScroll: true });
    else if (row === undefined) items[nearestThat(c, items.map(boxOf), at) ?? at]?.focus({ preventScroll: true });
    else {
      const to = onPref(c, items.map(boxOf), at);
      if ("by" in to) player.setPref(row.id, row.at + to.by);
      else items[to.to]?.focus({ preventScroll: true });
    }
    return true;
  };

  const onStory = (c: Command): boolean => {
    if (typeof c === "object") return player.chooseAt(c.choice), true;
    const all = pressable();
    const now = root.current === null ? null : deepFocus(root.current);
    if (c === "take") {
      if (now instanceof HTMLButtonElement) now.click();
      else if (all.length > 0 && !s.bare) all[0]?.focus({ preventScroll: true });
      else player.press();
    } else if (c === "back") player.back();
    else if (c === "pause") player.close();
    else if (c === "forward") player.forward();
    else if (c === "auto") player.auto();
    else if (c === "skip") player.skip();
    else if (c === "hide") player.hideWords();
    else if (c === "quick") void player.quickSave();
    else if (all.length > 0 && moveAmong(all, c)) return true;
    else if (c === "left") player.back();
    else if (c === "right") player.forward();
    return true;
  };

  // A page a mechanic added: back closes it, the flowchart steers its own map, the trust page has only its way back.
  const onAdded = (c: Command): boolean => {
    if (c === "back" || c === "pause") setAdded(undefined);
    else if (added === "routes") steerFlow?.(flow.current, c);
    else if (c === "take") hudLayer.current?.querySelector<HTMLElement>(".sheet button")?.click();
    return true;
  };

  const run = (c: Command): boolean => {
    if (!s.ready) return false;
    if (!over && page === "play" && livePad.current?.(c) === true) return true;
    if (!over) return addedOpen ? onAdded(c) : page === "play" ? onStory(c) : onShell(c);
    const all = [...(layer.current?.querySelectorAll<HTMLElement>(".ask button") ?? [])];
    if (c === "back" || c === "pause") return player.close();
    if (c === "take") (all.find((x) => x === focusedIn(x)) ?? all[0])?.click();
    else if (isDir(c)) moveAmong(all, c);
    return true;
  };
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(
    () =>
      followPads(window, (c) => {
        byHand.current = false;
        setKeyed(false);
        latest.current(c);
      }),
    [],
  );

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.nativeEvent === answered.current) return;
    // What is typed into a field is words, not commands; Escape still pauses.
    const into = e.nativeEvent.composedPath()[0];
    if ((into instanceof HTMLInputElement || into instanceof HTMLTextAreaElement) && e.key !== "Escape") return;
    const c = commandOf(e);
    if (c === undefined) return;
    answered.current = e.nativeEvent;
    player.wake();
    byHand.current = false;
    setKeyed(true);
    const mine = e.repeat && !repeats(c) ? true : run(c);
    if (!mine) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onStoryClick = (e: MouseEvent): void => {
    if (e.target instanceof Element && e.target.closest("button") !== null) return;
    player.press();
  };

  return (
    <div
      ref={root}
      style={BOX}
      tabIndex={-1}
      role="application"
      aria-label={game.title}
      onKeyDown={onKeyDown}
      // Space pressed on a button clicks as it is let go, in browsers that ask the key's release and not its press.
      onKeyUp={(e) => (e.key === " " ? e.preventDefault() : undefined)}
      onPointerDown={() => {
        byHand.current = true;
        setKeyed(false);
        player.wake();
      }}
      onPointerMove={(e) => (e.pointerType === "mouse" && page === "play" && Date.now() - near > NEAR_MS / 4 ? setNear(Date.now()) : undefined)}
    >
      {here !== undefined && (
        <div ref={story} style={LAYER} inert={!telling} onClick={onStoryClick}>
          {frame({
            ...(drawn === undefined ? {} : { hud: drawn }),
            asked: prefs,
            device,
            form,
            stage: <Stage picture={picture} alt={here.screen.title} cues={s.cues} beat={s.beat} arrived={s.arrived} moved={s.moved} paused={!telling} dice={arrival.dice} still={s.still} skin={skin} />,
            pictured: picture !== undefined,
            screenId: here.screen.id,
            title: here.screen.title,
            ...(speaker === undefined ? {} : { speaker }),
            ...(text === undefined ? {} : { text, line: <Reveal key={s.moved} text={text} full={s.full} cps={prefs.textSpeed} paused={!telling || s.bare} /> }),
            full: s.full,
            ...(portrait === undefined ? {} : { portrait }),
            choices: talking ? [] : choices,
            ...(recall === undefined || talking ? {} : { recall }),
            keyed,
            ...(s.timed === undefined ? {} : { timed: s.timed }),
            paused: !telling || s.bare,
            still: s.still,
            ...(ended === undefined ? {} : { ending: ended }),
            stranded: !s.replay && strandedAt(game, play),
            bare: s.bare,
            choose,
            again: () => (player.ripe ? player.newGame() : undefined),
            toTitle: () => (player.ripe ? player.toTitle() : undefined),
          })}
        </div>
      )}
      {s.ready && view !== undefined && (
        <Shadow sheets={sheets} inert={over || (addedOpen && added !== "routes")} style={counters.length > 0 ? { ...LAYER, bottom: COUNTER_STRIP[form], containerType: "size" } : LAYER}>
          {addedOpen && added === "routes" && mech?.flowchart !== undefined ? (
            <div ref={flow} style={{ ...LAYER, ...(skin as CSSProperties) }}>
              <Suspense fallback={null}>
                <FlowPage game={game} profile={profile} marks={mech.flowchart.marks} playFrom={mech.flowchart.playFrom} onPlayFrom={playFrom} onClose={() => setAdded(undefined)} />
              </Suspense>
            </div>
          ) : (
            <Shell ref={shell} key={`${s.stack.length} ${page}`} view={view} device={device} still={s.still} skin={skin} hand={player.handOf(view.page)} live={!over && !addedOpen} sheet={sheet} acts={{ hold: (id) => player.hold(view.page, id), take, setPref: (id, at) => player.setPref(id, at), back: () => player.close() }} />
          )}
        </Shadow>
      )}
      <Hud
        device={device}
        skin={skin}
        still={s.still}
        telling={telling && !s.bare}
        paused={page === "menu" && !over && !addedOpen}
        arrived={arrival.arrived}
        notices={arrival.notices}
        counters={counters}
        trust={addedOpen && added === "trust" ? trustOf(game, here?.step.flags) : undefined}
        media={media}
        cap={BACK_CAPS[device]}
        onClose={() => setAdded(undefined)}
        layer={hudLayer}
      />
      {heart && s.play !== undefined ? (
        <Suspense fallback={null}>
          <div style={{ ...LAYER, display: telling ? undefined : "none" }}>
            <DateLayer key={arrival.arrived} game={game} here={here} play={s.play} talk={talking ? { roleId: talk.roleId, turnsMax: talk.turnsMax, live } : undefined} said={held} onSaid={setHeld} painted={painted} media={media} skin={skin} form={form} onPad={(h) => (livePad.current = h)} choose={choose} onDone={liveDone} onPause={() => player.close()} again={() => player.newGame()} retry={(p) => player.retry(p)} />
          </div>
        </Suspense>
      ) : (
        talking &&
        here !== undefined && (
          <Suspense fallback={null}><LiveBox key={arrival.arrived} screen={here.screen} role={talker} live={live} turnsMax={talk.turnsMax} onOutcome={(id) => player.choose(id)} onDone={liveDone} {...(recall !== undefined && recall.speaker === talker.name ? { opener: recall.text } : {})} media={media} skin={skin} form={form} onPad={(h) => (livePad.current = h)} /></Suspense>
        )
      )}
      {mech?.world !== undefined && (world !== undefined || paint !== undefined) && (
        <Suspense fallback={null}><World player={player} s={s} seam={world} paint={paint} onPaint={setPainted} /></Suspense>
      )}
      <Engine player={player} s={s} device={device} skin={skin} tools={heart ? "left" : form === "portrait" || hud === undefined || hud.panel.position === "bottom" ? "right" : hud.panel.position === "side" ? "left" : "foot"} near={near !== 0} say={said} layer={layer} file={file} />
    </div>
  );
}

const isDir = (c: Command): c is Dir => c === "left" || c === "right" || c === "up" || c === "down";

/** What has the focus inside `el`, through the shadow roots in it. */
function deepFocus(el: HTMLElement): Element | null {
  let now = focusedIn(el);
  if (now === null || !el.contains(now)) return null;
  while (now?.shadowRoot?.activeElement != null) now = now.shadowRoot.activeElement;
  return now;
}

/** Ask the browser for a picture ahead of its screen. */
export const warmWith =
  (media: MediaResolver) =>
  (blobSha: string): void => {
    const url = media(blobSha, "picture");
    if (url !== undefined) new Image().src = url;
  };
