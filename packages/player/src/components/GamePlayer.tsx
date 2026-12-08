"use client";

import type { HudStyle } from "@gt/domain/gameLook";
import { portraitFor } from "@gt/domain/gamePortrait";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";

import { speakerOf, standing } from "../game.ts";
import { commandOf, repeats, type Command } from "../input/commands.ts";
import { boxOf, focusedIn, moveAmong, nearestThat, onPref, type Dir } from "../input/nav.ts";
import { followPads } from "../input/pad.ts";
import type { MediaResolver } from "../media.ts";
import type { Player } from "../player.ts";
import { FILE_ITEM, pageView } from "../shell/pages.ts";
import { prefRows } from "../shell/prefs.ts";
import { formOf, readableHud, skinOf, type Device, type Faces } from "../shell/skin.ts";
import { BASE_CSS } from "../shells/base.css.ts";
import { GUARD_CSS, ORDER_CSS } from "../shells/guard.css.ts";
import { pictureOf } from "../stage/preload.ts";
import { choicesAt, strandedAt } from "../state/moves.ts";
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
};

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

export function GamePlayer<H extends HudStyle>({ player, device, hud, faces, media, sheet, frame }: GamePlayerProps<H>) {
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
  const { game, play, prefs, saves, unread, profile } = s;
  const page = s.stack.at(-1) ?? "title";
  const form = formOf(device);
  const over = s.ask !== undefined || s.told !== undefined;
  const telling = s.ready && page === "play" && !over;

  const skin = useMemo(() => skinOf(hud, faces, form, prefs), [hud, faces, form, prefs]);
  const view = useMemo(() => (page === "play" ? undefined : pageView(page, { game, media, play, saves, unread, profile, prefs })), [page, game, media, play, saves, unread, profile, prefs]);
  const sheets = useMemo(() => [ORDER_CSS, BASE_CSS, ...(sheet === undefined ? [] : [sheet]), GUARD_CSS], [sheet]);

  useEffect(() => {
    if (near === 0) return;
    const id = setTimeout(() => setNear(0), NEAR_MS);
    return () => clearTimeout(id);
  }, [near]);

  /* ── the story's frame ─────────────────────────────────────────────────── */

  const here = standing(game, play);
  const choices = useMemo(() => (s.replay ? [] : choicesAt(game, play)), [game, play, s.replay]);
  const speaker = here?.line === undefined ? undefined : speakerOf(game, here.line.roleId);
  const ended = here !== undefined && here.line === undefined && !s.replay ? here.screen.ending : undefined;
  const sha = here === undefined ? undefined : pictureOf(here.screen);
  const picture = sha === undefined ? undefined : media(sha, "picture");
  const face = here?.line === undefined ? undefined : portraitFor(game.roles.find((r) => r.id === here.line?.roleId), here.line.pose);
  const portrait = face === undefined ? undefined : media(face.blobSha, "portrait");
  const drawn = useMemo(() => readableHud(hud, prefs), [hud, prefs]);
  const text = here?.line?.text;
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

  const take = useCallback(
    (id: string): void => {
      const at = player.page;
      if (at === "play") return;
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
    const row = player.page === "prefs" ? prefRows(player.snapshot().prefs)[at] : undefined;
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

  const run = (c: Command): boolean => {
    if (!s.ready) return false;
    if (!over) return page === "play" ? onStory(c) : onShell(c);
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
        latest.current(c);
      }),
    [],
  );

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.nativeEvent === answered.current) return;
    const c = commandOf(e);
    if (c === undefined) return;
    answered.current = e.nativeEvent;
    player.wake();
    byHand.current = false;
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
            stage: <Stage picture={picture} alt={here.screen.title} cues={s.cues} beat={s.beat} arrived={s.arrived} moved={s.moved} paused={!telling} />,
            pictured: picture !== undefined,
            screenId: here.screen.id,
            title: here.screen.title,
            ...(speaker === undefined ? {} : { speaker }),
            ...(text === undefined ? {} : { text, line: <Reveal key={s.moved} text={text} full={s.full} cps={prefs.textSpeed} paused={!telling || s.bare} /> }),
            full: s.full,
            ...(portrait === undefined ? {} : { portrait }),
            choices,
            ...(s.timed === undefined ? {} : { timed: s.timed }),
            paused: !telling || s.bare,
            still: s.still,
            ...(ended === undefined ? {} : { ending: ended }),
            stranded: !s.replay && strandedAt(game, play),
            bare: s.bare,
            choose: (id) => player.choose(id),
            again: () => (player.ripe ? player.newGame() : undefined),
            toTitle: () => (player.ripe ? player.toTitle() : undefined),
          })}
        </div>
      )}
      {s.ready && view !== undefined && (
        <Shadow sheets={sheets} inert={over}>
          <Shell ref={shell} key={`${s.stack.length} ${page}`} view={view} device={device} still={s.still} skin={skin} hand={player.handOf(view.page)} live={!over} sheet={sheet} acts={{ hold: (id) => player.hold(view.page, id), take, setPref: (id, at) => player.setPref(id, at), back: () => player.close() }} />
        </Shadow>
      )}
      <Engine player={player} s={s} device={device} skin={skin} tools={form === "portrait" || hud === undefined || hud.panel.position === "bottom" ? "right" : hud.panel.position === "side" ? "left" : "foot"} near={near !== 0} say={said} layer={layer} file={file} />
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
