"use client";

// KEEP THIS WALK (spark game-engine WP-E): the road walked so far, under a name, as one of the game's saved walks: its picks and
// the screen it stands on. The room's Checks department plays them again and says which still hold. The server plays it
// from the start before it is kept, so a road with a flag turned by hand on it is refused in the store's words.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field } from "@gt/ui/components/field/Field.tsx";
import { GAME_MAX } from "@gt/domain/game";
import { hereOf } from "@gt/domain/gamePlay";
import type { Play } from "@gt/domain/gameRun";
import { walkOf } from "@gt/domain/gameWalk";

import type { RoomActs } from "../_room/acts.ts";
import type { PinActs } from "./PinBar.tsx";
import s from "./service.module.css";

/** The choices a walk took, in order, and the checks among them that failed (tiger C1: a walk through a failed roll keeps it,
 *  so it replays as it fell). Its routes are not named: playing it again follows them. */
export const picksOf = (p: Play): { readonly picks: readonly string[]; readonly fails?: readonly number[] } => walkOf(p.walk);

export function KeepWalk({ slug, play, title, keepWalk, keepAt, onKept }: { readonly slug: string; readonly play: Play; readonly title: string; readonly keepWalk: RoomActs["keepWalk"]; readonly keepAt?: PinActs["keepAt"] | undefined; readonly onKept: () => void }) {
  const [name, setName] = useState(`to ${title}`.slice(0, GAME_MAX.title));
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(false);
  const [error, setError] = useState<string>();
  const screenId = hereOf(play.walk)?.screen;
  const keep = async (): Promise<void> => {
    if (busy || screenId === undefined) return;
    setBusy(true);
    setError(undefined);
    const { picks, fails } = picksOf(play);
    // Without the room's keepAt the failed rolls cannot be sent, and such a walk is refused as ending elsewhere.
    const r = keepAt === undefined ? await keepWalk({ slug, name, picks: [...picks], screenId }) : await keepAt({ slug, name, picks: [...picks], screenId, ...(fails === undefined ? {} : { fails: [...fails] }) });
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    setKept(true);
    onKept();
  };
  return (
    <div className={s.keep} data-role="keep-walk">
      <Field label="walk name" value={name} onChange={setName} maxLength={GAME_MAX.title} />
      {kept ? <Chip label="kept" tone="emerald" casing="lower" /> : <Button label="keep this walk" size="sm" tone="cyan" pending={busy} disabled={name.trim() === ""} onPress={() => void keep()} />}
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}
