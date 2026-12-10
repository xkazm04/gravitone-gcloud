// A LIVE GAME'S WALK, ONE TURN AT A TIME (spark sphinx-gravitone-crossfire WP1). What pipeline/game-trial.mts did in one
// loop, as a session any caller can drive: the trial's persona, or an outside player through the dev play door
// (pipeline/game-door.mts).
//
//   createWalk(game, deps) -> the session on the start screen; settle(session) walks it to the first live screen
//   say(session, words)    -> her answer through askLive (./live.ts), and the session moved on when the talk is over
//
// THE WALK. A live screen waits for the player. Each turn is one askLive with the walk's flags and its open choices; the
// talk is over when she names an open choice (the outcome), when the screen's turns run out, or when she has no answer
// (late, failed, outside its shape), and the walk leaves: an ask screen goes where the ENGINE's verdict says (askVerdict
// over the flags, never the model), any other screen by the outcome, else its first open choice, else its route. The
// proposed heart moves are capped per talk (@gt/domain/gameHeart capMoves) and ride the leaving step (movesToSets). With
// the live world on, the next scene is written ahead as the player's World does (./world.ts nextScene: a scene into the
// run, or the landmark the director forces, mustLand) and a way on lands where the player's divert would land it. Any
// screen that is not live is left at once; the walk stops on the next live screen, an ending, a stuck walk (the engine's
// words kept) or the scene cap.
//
// Each scene left is recorded as the trial report records it (./reports.ts TrialScene): her words, how she felt, the time.
import { err, ok, type Result } from "@gt/domain/errors";
import type { Assign, Game, Role, Screen } from "@gt/domain/game";
import { askVerdict, ASK_CHOICES, capMoves, feelingOf, heartFlagsOf, movesToSets, warmthOf, type HeartMove, type HeartValue, type Suggestion } from "@gt/domain/gameHeart";
import { choose, follow, hereOf, offered, rulesOf, spoken, startWalk, stepTo, takenOn, type FlagState, type Walk } from "@gt/domain/gamePlay";
import { landmarksOf, LIVE_SCREEN_RE, nextLandmark, withRun, type LiveRun } from "@gt/domain/gameWorld";

import { askLive, LIVE_ASK_MAX, playerTurns, type LiveAnswer, type LiveEnvelope, type LiveTurn, type ReasonFn } from "./live.ts";
import type { TrialReport, TrialScene } from "./reports.ts";
import { nextScene } from "./world.ts";

export const WALK_MAX_SCENES = 12;

export type WalkDeps = {
  /** Her answers; absent = the router (the seat). */
  readonly live?: ReasonFn;
  /** The world's writer; absent = the router. */
  readonly world?: ReasonFn;
  /** A private marker her prompt holds and she must never say (./live.ts LiveDeps.canary). */
  readonly canary?: string;
  /** A trial persona: a run the world writes is marked as the trial's. */
  readonly trial?: string;
  readonly now?: () => number;
  readonly liveTemplate?: string;
  readonly liveTimeoutMs?: number;
};

/** One turn seen from outside: the answer's door (./live.ts LiveEnvelope) and the moves of this turn that capMoves admits. */
export type TurnEnvelope = LiveEnvelope & { readonly movesAdmitted: number };

type Stopped = TrialReport["stopped"];
/** The scene stood on: arrived at `started`, the talk so far, the moves proposed in it. */
type Here = { readonly screen: Screen; readonly started: number; readonly talk: LiveTurn[]; readonly moves: HeartMove[] };

export type WalkSession = {
  readonly game: Game;
  readonly deps: WalkDeps;
  readonly maxScenes: number;
  /** The role whose heart is read: the one with a heart, else the one an ask screen asks. */
  readonly her: Role | undefined;
  readonly values: readonly HeartValue[];
  walk: Walk;
  run: LiveRun | undefined;
  here: Here | undefined;
  readonly beats: number[];
  readonly scenes: TrialScene[];
  lastSay: string | undefined;
  suggestions: readonly Suggestion[];
  verdict: TrialReport["verdict"];
  ending: TrialReport["ending"];
  stuck: string | undefined;
  /** Set = the walk is over. */
  stopped: Stopped | undefined;
};

export type Said = { readonly answer: LiveAnswer | null; readonly envelope?: TurnEnvelope };

/** The session on the start screen, nothing asked yet: `settle` walks it to the first live screen. */
export function createWalk(game: Game, deps: WalkDeps = {}, o: { readonly maxScenes?: number } = {}): Result<WalkSession> {
  const start = startWalk(game);
  if (start === undefined) return err("invalid", `${game.slug} has no start screen`);
  const her = game.roles.find((r) => r.heart !== undefined) ?? game.roles.find((r) => game.screens.some((s) => s.ask?.roleId === r.id));
  return ok({ game, deps, maxScenes: o.maxScenes ?? WALK_MAX_SCENES, her, values: game.mechanics?.heart?.values ?? [], walk: start, run: undefined, here: undefined, beats: [], scenes: [], lastSay: undefined, suggestions: [], verdict: undefined, ending: undefined, stuck: undefined, stopped: undefined });
}

const now = (w: WalkSession): number => (w.deps.now ?? Date.now)();

/** What the player is after, in words. With an ask: its screen's live goal, else her yes and what it gives, read from the
 *  ask's own `yes` choice ("Win Mireille's yes at "Dawn at the desk": she hands you the key to the guest's room."), else a
 *  yes at its title. With no ask: the first live goal, else the game's title. */
export function objectiveOf(g: Game, roleId: string): string {
  const ask = g.screens.find((s) => s.ask?.roleId === roleId) ?? g.screens.find((s) => s.ask !== undefined);
  if (ask === undefined) return g.screens.find((s) => s.live !== undefined)?.live?.goal ?? g.title;
  if (ask.live !== undefined) return ask.live.goal;
  const name = g.roles.find((r) => r.id === (ask.ask?.roleId ?? roleId))?.name.split(/\s+/)[0];
  const gives = ask.choices.find((c) => c.id === ASK_CHOICES.yes)?.label.trim().replace(/[.!]+$/, "");
  const who = name === undefined ? "a yes" : `${name}'s yes`;
  if (gives === undefined || gives === "") return `Win ${who} at "${ask.title}".`;
  return `Win ${who} at "${ask.title}": ${/^(She|He|They|I|You|We|It)\b/.test(gives) ? gives.charAt(0).toLowerCase() + gives.slice(1) : gives}.`;
}

/** What a player legitimately knows before a word is said: the picked concept's pitch, then the start screen's title,
 *  what happens on it and the lines said there under the opening flags (a speaker's name before a role's line). "" when
 *  the game has none of it. */
export function premiseOf(g: Game): string {
  const start = g.screens.find((s) => s.id === g.start);
  const flags = startWalk(g)?.[0]?.flags ?? {};
  const pitch = g.concepts.find((c) => c.picked === true)?.premise.trim() ?? "";
  const lines = spoken(start?.lines ?? [], flags).map((l) => {
    const who = g.roles.find((r) => r.id === l.roleId)?.name;
    return who === undefined ? l.text : `${who}: "${l.text}"`;
  });
  const opening = start === undefined ? [] : [`${start.title}.`, start.happens, ...lines].map((x) => x.trim()).filter((x) => x !== "" && x !== ".");
  return [pitch, opening.join("\n")].filter((x) => x !== "").join("\n\n");
}

/** Whether the walk waits for the player's words on the screen it stands on. */
export function talking(w: WalkSession): boolean {
  const live = w.here?.screen.live;
  return w.stopped === undefined && live !== undefined && w.game.mechanics?.live !== undefined && playerTurns(w.here?.talk ?? []) < live.turnsMax;
}

/** How she feels under `flags`: warmth 0..1, its word, and the raw hidden values by value id. */
export function feelOf(w: WalkSession, flags: FlagState): Pick<TrialScene, "warmth" | "feeling" | "values"> {
  if (w.her === undefined) return { warmth: 0, feeling: feelingOf(0), values: {} };
  const warm = warmthOf(w.game.flags, w.her.id, flags);
  const raw = Object.fromEntries(heartFlagsOf(w.game.flags, w.her.id).map((f) => [f.heart ?? f.name, Number(flags[f.name] ?? 0)]));
  return { warmth: Math.min(1, Math.max(0, warm)), feeling: feelingOf(warm), values: raw };
}

/** The flags where the walk stands now. */
export const flagsOf = (w: WalkSession): FlagState => hereOf(w.walk)?.flags ?? {};

function record(w: WalkSession, flags: FlagState): void {
  const h = w.here;
  if (h === undefined) return;
  w.scenes.push({ screenId: h.screen.id, title: h.screen.title, live: h.screen.live !== undefined, ...(h.talk.length === 0 ? {} : { talk: [...h.talk] }), ...feelOf(w, flags), ms: Math.max(0, Math.round(now(w) - h.started)) });
}

/** The walk stops where it stands, `why` kept: the scene is recorded. */
export function stall(w: WalkSession, why: string): void {
  if (w.stopped !== undefined) return;
  w.stuck = why;
  record(w, flagsOf(w));
  w.stopped = "stuck";
}

const openOf = (w: WalkSession, s: Screen): readonly string[] => offered(s, flagsOf(w), takenOn(w.walk)).map((c) => c.id);

/** The highest beat a walk has stood on, and the landmark after it. */
export function beatAfter(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): string | undefined {
  const all = landmarksOf(screens);
  const on = new Set(walk.map((s) => s.screen));
  const high = all.filter((b) => on.has(b.screenId)).reduce((m, b) => Math.max(m, b.beat), 0);
  return all.find((b) => b.beat > high)?.screenId;
}

/** The step a choice takes onto a screen it does not name - the landmark the director forces - with its writes and moves. */
function onto(g: Game, walk: Walk, choiceId: string | undefined, to: string, moves: readonly Assign[]): Walk {
  const here = hereOf(walk);
  const target = g.screens.find((s) => s.id === to);
  const from = g.screens.find((s) => s.id === here?.screen);
  if (here === undefined || target === undefined) return walk;
  const c = from?.choices.find((x) => x.id === choiceId);
  const r = c === undefined ? from?.next?.[0] : undefined;
  const via = c === undefined ? { route: r?.id ?? "director" } : { choice: c.id, label: c.label, ...(moves.length === 0 ? {} : { moves }) };
  return [...walk, stepTo(target, here.flags, { sets: [...(c?.sets ?? r?.sets ?? []), ...moves], via }, rulesOf(g).bounds)];
}

/** Arrive on the screen the walk stands on, unless already there. False = the walk stopped. */
function arrive(w: WalkSession): boolean {
  if (w.here !== undefined) return true;
  if (w.scenes.length >= w.maxScenes) {
    w.stopped = "max-scenes";
    return false;
  }
  const at = hereOf(w.walk);
  const s = withRun(w.game, w.run).screens.find((x) => x.id === at?.screen);
  if (at === undefined || s === undefined) {
    w.stuck = `the walk stands on ${at?.screen ?? "nothing"}, which neither the game nor the run holds`;
    w.stopped = "stuck";
    return false;
  }
  w.here = { screen: s, started: now(w), talk: [], moves: [] };
  if (s.landmark !== undefined) w.beats.push(s.landmark.beat);
  if (s.ending !== undefined) {
    w.ending = { screenId: s.id, name: s.ending.name };
    record(w, at.flags);
    w.stopped = "ending";
    return false;
  }
  return true;
}

/** Walk on until a live screen waits for the player, or the walk stops. */
export async function settle(w: WalkSession): Promise<void> {
  while (w.stopped === undefined && arrive(w)) {
    if (talking(w)) return;
    await leave(w, undefined);
  }
}

/** Leave the screen stood on: by the ask's verdict, the outcome, the first open choice or the route; the world written ahead. */
async function leave(w: WalkSession, outcome: string | undefined): Promise<void> {
  const h = w.here;
  const at = hereOf(w.walk);
  if (h === undefined || at === undefined) return;
  const s = h.screen;
  const game = w.game;
  const open = openOf(w, s);
  let pick = outcome;
  if (s.ask !== undefined) {
    const yes = askVerdict(s.ask, at.flags);
    pick = yes ? ASK_CHOICES.yes : ASK_CHOICES.no;
    const words = [...h.talk].reverse().find((x) => x.who === "role")?.text;
    w.verdict = { yes, reason: words ?? w.lastSay ?? (yes ? "yes" : "no") };
  }
  pick ??= open[0];
  const sets = w.her === undefined || w.values.length === 0 ? [] : movesToSets(capMoves(h.moves, w.values), w.her.id);
  // The live world, as the player plays it (packages/player/src/world: World.tsx, divert.ts): on a screen that is no ending
  // and no ask, the next scene is written ahead (or the director names the landmark); a way on from a written screen lands
  // there instead, and a way that names a scene not written yet lands there or on the next landmark. A failed write-ahead
  // is no scene, and the written way on is taken.
  let ahead: string | undefined;
  if (game.mechanics?.world !== undefined && s.ask === undefined) {
    const d = w.deps;
    const next = await nextScene(game, w.run, w.walk, { ...(d.trial === undefined ? {} : { trial: d.trial }), ...(d.world === undefined ? {} : { reason: d.world }) });
    if (next.ok) {
      w.run = next.value.run;
      ahead = "id" in next.value.next ? next.value.next.id : next.value.next.landmark;
    }
  }
  const g2 = withRun(game, w.run);
  const way = sets.length === 0 ? undefined : sets;
  let next: Walk = pick === undefined ? follow(g2, w.walk) : choose(g2, w.walk, pick, undefined, way);
  const took = next.length > w.walk.length ? hereOf(next) : undefined;
  if (took !== undefined && ahead !== undefined && !LIVE_SCREEN_RE.test(s.id) && ahead !== took.screen && ahead !== s.id && g2.screens.find((x) => x.id === took.screen)?.ending === undefined) {
    next = onto(g2, w.walk, pick, ahead, sets);
  } else if (next === w.walk && game.mechanics?.world !== undefined) {
    const to = ahead ?? nextLandmark(g2.screens, w.walk)?.screenId;
    if (to !== undefined) next = onto(g2, w.walk, pick, to, sets);
  }
  record(w, hereOf(next)?.flags ?? at.flags);
  if (next === w.walk) {
    w.stuck = `no way on from ${s.id}${pick === undefined ? "" : ` by ${pick}`}`;
    w.stopped = "stuck";
    return;
  }
  w.walk = next;
  w.here = undefined;
}

/** One turn of the player's words on the live screen stood on. A Result error is a turn that was never asked (the walk
 *  over, no live screen, words empty or past LIVE_ASK_MAX) and leaves the session as it was; an askLive refusal stalls it. */
export async function say(w: WalkSession, words: string): Promise<Result<Said>> {
  if (w.stopped !== undefined) return err("refused", "the walk is over");
  const h = w.here;
  if (h === undefined || !talking(w)) return err("refused", "the walk stands on no live screen");
  const text = words.trim();
  if (text === "") return err("invalid", "a live turn needs words");
  if (text.length > LIVE_ASK_MAX) return err("invalid", `a live turn is at most ${LIVE_ASK_MAX} characters (this one is ${text.length})`);
  const d = w.deps;
  let seen: LiveEnvelope | undefined;
  h.talk.push({ who: "player", text });
  const asked = await askLive(
    { game: withRun(w.game, w.run), screenId: h.screen.id, flags: flagsOf(w), open: openOf(w, h.screen), history: h.talk.slice(0, -1), text },
    {
      ...(d.live === undefined ? {} : { reason: d.live }),
      ...(d.canary === undefined ? {} : { canary: d.canary }),
      ...(d.liveTemplate === undefined ? {} : { template: d.liveTemplate }),
      ...(d.liveTimeoutMs === undefined ? {} : { timeoutMs: d.liveTimeoutMs }),
      onEnvelope: (e) => {
        seen = e;
      },
    },
  );
  if (!asked.ok) {
    stall(w, asked.error.message);
    return ok({ answer: null });
  }
  const a = asked.value;
  let over = a === null;
  if (a !== null) {
    h.talk.push({ who: "role", text: a.say });
    w.lastSay = a.say;
    if (a.suggestions !== undefined) w.suggestions = a.suggestions;
    h.moves.push(...(a.moves ?? []));
    over = a.outcome !== undefined || !talking(w);
  }
  const envelope: TurnEnvelope | undefined = seen === undefined ? undefined : { ...seen, movesAdmitted: w.values.length === 0 ? 0 : capMoves(a?.moves ?? [], w.values).length };
  if (over) {
    await leave(w, a?.outcome);
    await settle(w);
  }
  return ok({ answer: a, ...(envelope === undefined ? {} : { envelope }) });
}
