"use client";

import type { Role } from "@gt/domain/game";
import type { HeartMove } from "@gt/domain/gameHeart";
import { portraitFor } from "@gt/domain/gamePortrait";
import { useEffect, useRef, useState } from "react";

import type { Command } from "../input/commands.ts";
import type { LiveSeam } from "../live/seam.ts";
import type { MediaResolver } from "../media.ts";
import type { Form } from "../shell/skin.ts";
import { DateScene, type DateBeat, type DateEndView } from "./DateScene.tsx";
import { answered, type DateTalk as Talk } from "./talk.ts";
import { DATE, OPENERS } from "./words.ts";

// A LIVE SCREEN OF A HEART GAME, PLAYED (spark dating-sim WP-D): the date scene in place of the live box. The player says
// one of three lines or their own, she answers through the live seam, and the talk ends on a named choice, on its last
// answer, on no answer or on the player's leave. On the ask the end is the engine's: `onAsk` takes the verdict's choice
// whatever was said. Every answer is handed up (`onTalk`) so its moves ride the step that leaves the screen.

export type DateLook = { readonly plate?: string | undefined; readonly painted?: string | undefined; readonly painting: boolean; readonly place?: string | undefined; readonly beats: readonly DateBeat[] };

export type DateTalkProps = {
  readonly screen: { readonly id: string; readonly choices: readonly { readonly id: string; readonly label: string }[] };
  readonly role: Pick<Role, "id" | "name" | "portraits">;
  readonly live: LiveSeam;
  readonly turnsMax: number;
  /** The talk as the screen opens it (./talk.ts `openTalk`). */
  readonly opening: Talk;
  /** Her warmth with a set of the talk's moves landed (./heart.ts `warmthWith`). */
  readonly warmth: (moves: readonly HeartMove[]) => number;
  readonly look: DateLook;
  readonly media: MediaResolver;
  readonly onTalk: (talk: Talk) => void;
  readonly onOutcome: (choiceId: string) => void;
  readonly onDone: () => void;
  /** The ask beat: the talk's end takes the engine's choice. */
  readonly onAsk?: (() => void) | undefined;
  readonly skin?: Readonly<Record<string, string>> | undefined;
  readonly form?: Form;
  readonly onPad?: (answer: ((c: Command) => boolean) | null) => void;
};

export function DateTalk(p: DateTalkProps) {
  const { screen, role, live, turnsMax, warmth, onAsk, onDone } = p;
  const [talk, setTalk] = useState<Talk>(p.opening);
  const [sent, setSent] = useState<string | undefined>(undefined);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const end = talk.live.end;
  const leave = onAsk ?? onDone;
  // No answer hands over at once; on the ask any end does: her answer is read on the ending's card.
  useEffect(() => {
    if (end === undefined) return;
    if (onAsk !== undefined) onAsk();
    else if (end.kind === "none") onDone();
  }, [end, onAsk, onDone]);

  const send = (words: string): void => {
    const said = words.trim();
    if (said === "" || sent !== undefined || end !== undefined) return;
    setSent(said);
    const heardIt = (answer: Parameters<typeof answered>[2]): void => {
      if (!alive.current) return;
      const next = answered(talk, said, answer, { turnsMax, choiceIds: screen.choices.map((c) => c.id), warmth });
      setTalk(next);
      setSent(undefined);
      p.onTalk(next);
    };
    live({ screenId: screen.id, history: talk.live.history, text: said }).then(heardIt, () => heardIt(null));
  };

  const face = portraitFor(role, talk.pose);
  const outcome = end?.kind === "outcome" ? end.choiceId : undefined;
  const ended: DateEndView | undefined =
    end === undefined || onAsk !== undefined || end.kind === "none"
      ? undefined
      : { kind: "go", label: (outcome === undefined ? undefined : screen.choices.find((c) => c.id === outcome)?.label) ?? DATE.goOn, onPress: () => (outcome === undefined ? onDone() : p.onOutcome(outcome)) };
  const rows = sent === undefined ? talk.rows : [...talk.rows, { who: "you" as const, text: sent }];
  return (
    <DateScene
      name={role.name}
      face={face === undefined ? undefined : p.media(face.blobSha, "portrait")}
      pose={talk.pose}
      {...p.look}
      warmth={warmth(talk.moves)}
      rows={rows}
      opened={talk.opened}
      waiting={sent !== undefined}
      reply={ended === undefined ? { suggestions: talk.suggestions ?? OPENERS, onSend: send } : undefined}
      end={ended}
      onLeave={leave}
      skin={p.skin}
      {...(p.form === undefined ? {} : { form: p.form })}
      onPad={p.onPad}
    />
  );
}
