"use client";

import { ASK_CHOICES, warmthOf } from "@gt/domain/gameHeart";
import { portraitFor } from "@gt/domain/gamePortrait";
import type { Play } from "@gt/domain/gameRun";

import type { PlayerGame, Standing } from "../game.ts";
import type { Command } from "../input/commands.ts";
import type { LiveSeam } from "../live/seam.ts";
import type { MediaResolver } from "../media.ts";
import type { Form } from "../shell/skin.ts";
import { pictureOf } from "../stage/preload.ts";
import type { Painted } from "../world/paint.ts";
import { DateScene } from "./DateScene.tsx";
import { DateTalk, type DateLook } from "./DateTalk.tsx";
import { beatsOf, endingKind, retryPlay, warmthWith } from "./heart.ts";
import type { Said } from "./said.ts";
import { openTalk } from "./talk.ts";
import { DATE } from "./words.ts";

// THE DATE SCENE OVER THE STORY (spark dating-sim WP-D), loaded the first time a heart game needs it: a live screen's talk
// (./DateTalk.tsx), or the ending card from the moment an ending is reached - her last words and the ending's lines, the
// ending's name as the card, and the way on: "Again" after a yes, "Back to <beat>" after a refusal or a walk away
// (./heart.ts `retryPlay`).

export type DateLayerProps = {
  readonly game: PlayerGame;
  readonly here: Standing;
  readonly play: Play;
  /** The talk while a live screen is talked on; absent = the ending card. */
  readonly talk?: { readonly roleId: string; readonly turnsMax: number; readonly live: LiveSeam } | undefined;
  /** The talk held for its step (./said.ts), and where an answer hands the talk as it stands now. */
  readonly said: Said | undefined;
  readonly onSaid: (said: Said) => void;
  readonly painted: Painted | undefined;
  readonly media: MediaResolver;
  readonly skin?: Readonly<Record<string, string>> | undefined;
  readonly form: Form;
  readonly onPad: (answer: ((c: Command) => boolean) | null) => void;
  readonly choose: (choiceId: string) => void;
  readonly onDone: () => void;
  readonly onPause: () => void;
  readonly again: () => void;
  readonly retry: (p: Play) => void;
};

export function DateLayer(p: DateLayerProps) {
  const { game, here, media, talk } = p;
  const screen = here.screen;
  const painted = p.painted?.screenId === screen.id ? p.painted : undefined;
  const plate = pictureOf(screen) ?? game.locations.find((l) => l.id === screen.locationId)?.plateSha;
  const look: DateLook = {
    plate: plate === undefined ? undefined : media(plate, "picture"),
    painted: painted?.sha === undefined ? undefined : media(painted.sha, "picture"),
    painting: painted?.pending === true,
    place: game.locations.find((l) => l.id === screen.locationId)?.name,
    beats: beatsOf(game.screens, p.play.walk),
  };
  const shared = { media, skin: p.skin, form: p.form, onPad: p.onPad };

  if (talk !== undefined) {
    const role = game.roles.find((r) => r.id === talk.roleId);
    if (role === undefined) return null;
    const opening = openTalk(here.lines.filter((l) => l.roleId === role.id));
    return (
      <DateTalk
        screen={screen}
        role={role}
        live={talk.live}
        turnsMax={talk.turnsMax}
        opening={opening}
        warmth={(moves) => warmthWith(game, role.id, here.step.flags, moves)}
        look={look}
        onTalk={(t) => p.onSaid({ at: here.step, roleId: role.id, talk: t })}
        onOutcome={p.choose}
        onDone={p.onDone}
        // The verdict replaces whatever is picked on the ask (./said.ts `leaving`).
        onAsk={screen.ask === undefined ? undefined : () => p.choose(ASK_CHOICES.yes)}
        {...shared}
      />
    );
  }

  const walk = p.play.walk;
  const held = p.said?.at === walk.at(-2) ? p.said : undefined;
  const asked = game.screens.find((s) => s.id === walk.at(-2)?.screen)?.ask;
  const roleId = held?.roleId ?? asked?.roleId ?? here.lines.at(-1)?.roleId;
  const role = game.roles.find((r) => r.id === roleId) ?? game.roles[0];
  // Her answer on the ask, then the ending's own lines: the card reads under her last words.
  const rows = [...(held?.talk.rows ?? []), ...here.lines.map((l) => ({ who: "her" as const, text: l.text }))];
  const pose = held?.talk.pose ?? here.lines.at(-1)?.pose;
  const face = portraitFor(role, pose);
  const kind = endingKind(game.screens, walk);
  const back = kind === "no" ? retryPlay(game.screens, walk) : undefined;
  return (
    <DateScene
      name={role?.name ?? ""}
      face={face === undefined ? undefined : media(face.blobSha, "portrait")}
      pose={pose}
      {...look}
      warmth={role === undefined ? 0 : warmthOf(game.flags, role.id, here.step.flags)}
      rows={rows}
      opened={held?.talk.opened ?? rows.length}
      waiting={false}
      end={{ kind, ...(screen.ending === undefined ? {} : { card: screen.ending.name }), label: back === undefined ? DATE.again : DATE.back(back.title), onPress: () => (back === undefined ? p.again() : p.retry(back.play)) }}
      onLeave={p.onPause}
      skin={p.skin}
      form={p.form}
      onPad={p.onPad}
    />
  );
}
