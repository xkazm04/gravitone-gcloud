"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";

import type { Player } from "../player.ts";
import { formOf, type Device } from "../shell/skin.ts";
import { ENGINE_CSS } from "../shells/engine.css.ts";
import type { PlayerState } from "../state/state.ts";
import { SAY } from "../words.ts";
import { Shadow } from "./Shadow.tsx";

// THE ENGINE'S OWN LAYER (spark game-engine WP-B2; ../shells/engine.css.ts says why it is apart): the tools over the story, a
// question, what became of a save, the store's error, and what a screen reader is told as the story moves.

const SHEETS = [ENGINE_CSS];
const ICONS = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  auto: "M7 5l11 7-11 7z",
  skip: "M4 6l7 6-7 6zM13 6l7 6-7 6z",
  quick: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6",
  hide: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM4 20L20 4",
  pause: "M4 7h16M4 12h16M4 17h16",
} as const;

type Tool = { readonly icon: keyof typeof ICONS; readonly name: string; readonly on?: boolean; readonly off?: boolean; readonly act: () => void };

export type EngineProps = {
  readonly player: Player;
  readonly s: PlayerState;
  readonly device: Device;
  readonly skin: Readonly<Record<string, string>>;
  /** Where the HUD's panel leaves room. */
  readonly tools: "right" | "left" | "foot";
  /** A pointer moved a moment ago. */
  readonly near: boolean;
  /** The line or the choices, as said aloud. */
  readonly say: string;
  readonly layer: RefObject<HTMLDivElement | null>;
  readonly file: RefObject<HTMLInputElement | null>;
};

function Ask({ label, children, buttons }: { readonly label: string; readonly children: ReactNode; readonly buttons: readonly (readonly [string, () => void])[] }) {
  const box = useRef<HTMLDivElement>(null);
  // On the first button, which changes nothing.
  useLayoutEffect(() => box.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  return (
    <div className="over">
      <div ref={box} className="ask" role="alertdialog" aria-modal="true" aria-label={label}>
        {children}
        <div>
          {buttons.map(([word, act]) => (
            <button key={word} type="button" onClick={act}>
              {word}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Engine({ player, s, device, skin, tools, near, say, layer, file }: EngineProps) {
  const playing = s.stack.at(-1) === "play";
  const { ask, told } = s;
  const all: readonly Tool[] = s.replay
    ? [{ icon: "pause", name: SAY.back, act: () => player.close() }]
    : [
        { icon: "back", name: SAY.stepBack, act: () => player.back() },
        { icon: "next", name: SAY.next, act: () => player.forward() },
        { icon: "auto", name: SAY.auto, on: s.prefs.auto, act: () => player.auto() },
        { icon: "skip", name: SAY.skip, on: s.skipping, act: () => player.skip() },
        { icon: "quick", name: SAY.quick, act: () => void player.quickSave() },
        { icon: "hide", name: SAY.hide, act: () => player.hideWords() },
        { icon: "pause", name: SAY.pause, act: () => player.close() },
      ];
  return (
    <Shadow sheets={SHEETS} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <div ref={layer} className="engine" data-form={formOf(device)} data-device={device} data-still={s.still ? "" : undefined} style={skin as CSSProperties}>
        <p className="sr" aria-live="polite">
          {playing ? say : ""}
        </p>
        {playing && !s.bare && ask === undefined && told === undefined && (
          <div className="tools" role="toolbar" aria-label={s.game.title} data-at={tools} data-near={near ? "" : undefined}>
            {all.map((t) => (
              <button key={t.icon} type="button" onClick={t.act} aria-label={t.name} title={t.name} {...(t.on === undefined ? {} : { "aria-pressed": t.on })}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={ICONS[t.icon]} />
                </svg>
              </button>
            ))}
          </div>
        )}
        {s.kept > 0 && (
          <span key={s.kept} className="saved" role="status">
            {SAY.saved}
          </span>
        )}
        {s.trouble !== undefined && (
          <div className="trouble" role="alert">
            <span>{s.trouble}</span>
            <button type="button" onClick={() => player.dismiss()} aria-label={SAY.dismiss}>
              ×
            </button>
          </div>
        )}
        {ask !== undefined ? (
          <Ask
            label={ask.text}
            buttons={[
              [ask.no, () => player.answer(false)],
              [ask.yes, () => player.answer(true)],
            ]}
          >
            <p>{ask.text}</p>
          </Ask>
        ) : (
          told !== undefined && (
            <Ask label={told.join(" ")} buttons={[[SAY.goOn, () => player.heard()]]}>
              {told.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </Ask>
          )
        )}
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            f?.text().then(
              (t) => player.fileIn(t),
              (x: unknown) => player.fail(x instanceof Error ? x.message : String(x)),
            );
          }}
        />
      </div>
    </Shadow>
  );
}
