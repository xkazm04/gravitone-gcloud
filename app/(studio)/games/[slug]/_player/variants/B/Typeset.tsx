"use client";

// THE LINES SET ON THE PAGE (player B): every line shown so far stays on the page as a book's text does, the newest
// in full ink and the ones before it a step back; the first line of a screen opens on a drop cap. Dialogue carries its
// speaker in the HUD's display face; narration is set plain. A fleuron after the line in hand turns to the next one;
// a line with a take here carries its own play mark.
import type { PlayerProps, PlayerRole, PlayerVoice } from "../../types.ts";
import type { PlayLine, PlayScreen } from "../../playView.ts";
import b from "./leaf.module.css";

type Props = {
  readonly screen: PlayScreen;
  readonly roles: PlayerProps["roles"];
  readonly line: number;
  readonly done: boolean;
  readonly voice: PlayerVoice;
  readonly onNext: () => void;
  readonly onPlay: (lineId: string) => void;
};

const speakerOf = (l: PlayLine, roles: ReadonlyMap<string, PlayerRole>): string | undefined => (l.narrator ? undefined : (roles.get(l.roleId)?.name ?? l.speaker));

export function Typeset({ screen, roles, line, done, voice, onNext, onPlay }: Props) {
  const shown = screen.lines.slice(0, done ? screen.lines.length : line + 1);
  return (
    <div className={b.text}>
      <ol className={b.lines} aria-live="polite">
        {shown.map((l, i) => {
          const speaker = speakerOf(l, roles);
          const now = !done && i === line;
          const take = l.take !== undefined && !voice.unheard.has(l.id);
          const playing = voice.playing === l.id;
          return (
            <li key={l.id} className={b.line} data-now={now ? "" : undefined} data-first={i === 0 ? "" : undefined} data-narrator={l.narrator ? "" : undefined}>
              {speaker !== undefined && (
                <span className={b.speaker}>
                  {speaker}
                  {l.direction !== undefined && <i className={b.direction}>{l.direction}</i>}
                </span>
              )}
              <span className={b.words}>{l.text}</span>
              {take && voice.on && (
                <button
                  type="button"
                  className={b.take}
                  data-playing={playing ? "" : undefined}
                  onClick={() => onPlay(l.id)}
                  aria-label={`${playing ? "stop" : "play"} ${speaker ?? "narration"}: ${l.text}`}
                >
                  {playing ? "■" : "♪"}
                </button>
              )}
              {now && (
                <button type="button" className={b.fleuron} onClick={onNext} aria-label="Next line">
                  ❧
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
