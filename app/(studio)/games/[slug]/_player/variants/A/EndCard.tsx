"use client";

// THE END CARD (variant A, CINEMA): an ending's kind and name on the HUD's own panel over the darkened last frame, and
// the two ways back in - the screen the player was opened on, or the game's first. Drawn inside the Letterbox's scope,
// in the HUD's faces and colours, so it reads as the game's card rather than the studio's. Without handlers (a graded
// thumbnail) the two ways back are drawn, not pressable.
import type { Ending } from "@gt/domain/game";

import f from "./letterbox.module.css";

type Way = {
  readonly label: string;
  readonly onPress?: (() => void) | undefined;
};

function WayBack({ label, onPress }: Way) {
  return onPress === undefined ? (
    <span className={f.endAct}>{label}</span>
  ) : (
    <button type="button" className={f.endAct} onClick={onPress}>
      {label}
    </button>
  );
}

export function EndCard({
  ending,
  from,
  start,
  onRestart,
  onStartOver,
}: {
  readonly ending: Ending;
  readonly from: string;
  readonly start?: string | undefined;
  readonly onRestart?: () => void;
  readonly onStartOver?: () => void;
}) {
  return (
    <div className={f.end} data-kind={ending.kind}>
      <div className={f.endCard}>
        <span className={f.endKind}>{ending.kind} ending</span>
        <b className={f.endName}>{ending.name}</b>
        <span className={f.endActs}>
          <WayBack label={`again from ${from}`} onPress={onRestart} />
          {start !== undefined && start !== from && <WayBack label={`from ${start}`} onPress={onStartOver} />}
        </span>
      </div>
    </div>
  );
}
