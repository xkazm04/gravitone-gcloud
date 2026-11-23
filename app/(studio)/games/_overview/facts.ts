// THE /games OVERVIEW'S READING OF EACH GAME (spark games S2 WP6b), pure over the port's RoomView: what a poster, a
// pipeline row and an atlas ribbon draw. Every figure is the room's own (departments, endings, stage, acts), so the
// overview and the room never count a game two ways. The waits per stage are the room's MADE / STUCK in miniature:
// for each stage, what is done, and what waits on whom - the owner (a pick, a cast, a receipt) or the agent (words,
// drawings). A game is sorted by what waits on the owner.
import { ENDING_KINDS, GAME_STAGES, type EndingKind, type GameStage } from "@gt/domain/game";

import { pictureUrl, type RoomView } from "../_port/types.ts";

export type Who = "you" | "agent";
export type Wait = { readonly who: Who; readonly n: number; readonly words: string };
export type StageCell = {
  readonly stage: GameStage;
  readonly at: "done" | "now" | "ahead";
  /** What the stage holds when it is cleared (`326 written`). */
  readonly made?: string;
  readonly waits: readonly Wait[];
};

export type EndingFace = { readonly id: string; readonly kind: EndingKind; readonly name: string; readonly beat: number; readonly src?: string };

export type OverviewGame = {
  readonly slug: string;
  readonly title: string;
  readonly stage: GameStage;
  readonly side: RoomView["side"];
  /** The owning device's name, on a game another device owns. */
  readonly owner?: string;
  /** The start screen's picture (the blob address; Plate asks its width); absent when not drawn or not on this device. */
  readonly cover?: string;
  /** Why there is no cover: nothing drawn yet, or drawn on another device. */
  readonly coverAbsent?: "not drawn" | string;
  /** The picked concept, else the first the agent wrote. */
  readonly concept?: { readonly title: string; readonly look: string; readonly premise: string; readonly picked: boolean };
  readonly concepts: number;
  readonly screens: number;
  readonly written: number;
  readonly drawn: number;
  readonly picked: number;
  readonly roles: number;
  readonly cast: number;
  readonly lines: number;
  readonly voiced: number;
  readonly longest: number;
  readonly acts: number;
  readonly flags: number;
  readonly findings: number;
  readonly endings: Readonly<Record<EndingKind, number>>;
  /** Every ending, by beat. */
  readonly endingFaces: readonly EndingFace[];
  readonly cells: readonly StageCell[];
  /** The owner's waits across every stage, counted as acts (one per kind of wait). */
  readonly yours: readonly Wait[];
  readonly agents: readonly Wait[];
  readonly updatedAt: string;
};

export const stageIndex = (s: GameStage): number => GAME_STAGES.indexOf(s);
export const gameHref = (slug: string): string => `/games/${encodeURIComponent(slug)}`;
/** Where a game is worked on: its room, or - while no concept is picked - the concepts step of /games/new. */
export const workHref = (g: { readonly slug: string; readonly stage: GameStage }): string => (g.stage === "concepts" ? `/games/new?slug=${encodeURIComponent(g.slug)}` : gameHref(g.slug));
export const playHref = (slug: string): string => `/games/${encodeURIComponent(slug)}/play`;

const n = (k: number, one: string, many = `${one}s`): string => `${k} ${k === 1 ? one : many}`;

/** What waits at each stage, and on whom. Empty when nothing does. */
function waitsOf(v: RoomView): Readonly<Record<GameStage, readonly Wait[]>> {
  const g = v.game;
  const d = v.departments;
  const picked = g.concepts.some((c) => c.picked === true);
  const open = (g.proposals ?? []).filter((p) => p.kept === undefined).length;
  const out: Record<GameStage, Wait[]> = { concepts: [], outline: [], screens: [], art: [], cast: [], lines: [], playable: [] };
  if (g.concepts.length === 0) out.concepts.push({ who: "agent", n: 3, words: "3 concepts to write" });
  else if (!picked) out.concepts.push({ who: "you", n: g.concepts.length, words: `pick 1 of ${g.concepts.length} concepts` });
  if (g.start === undefined || d.screens === 0) out.outline.push({ who: "agent", n: 1, words: "the outline to write" });
  if (d.screens - d.written > 0) out.screens.push({ who: "agent", n: d.screens - d.written, words: `${n(d.screens - d.written, "screen")} to write` });
  if (open > 0) out.screens.push({ who: "you", n: open, words: `${n(open, "branch proposal")} to keep or drop` });
  if (d.screens - d.drawn > 0) out.art.push({ who: "agent", n: d.screens - d.drawn, words: `${n(d.screens - d.drawn, "screen")} to draw` });
  if (d.drawn - d.picked > 0) out.art.push({ who: "you", n: d.drawn - d.picked, words: `${n(d.drawn - d.picked, "picture")} to pick` });
  if (d.roles - d.cast > 0) out.cast.push({ who: "you", n: d.roles - d.cast, words: `${n(d.roles - d.cast, "role")} to cast` });
  if (d.waiting.lines > 0) out.lines.push({ who: "you", n: d.waiting.lines, words: `${n(d.waiting.lines, "take")} wait on ${n(d.waiting.voices, "voice")}` });
  if (d.stale > 0) out.lines.push({ who: "you", n: d.stale, words: `${n(d.stale, "stale take")}` });
  return out;
}

function madeOf(v: RoomView, s: GameStage): string {
  const d = v.departments;
  switch (s) {
    case "concepts":
      return v.game.concepts.find((c) => c.picked === true)?.title ?? n(v.game.concepts.length, "concept");
    case "outline":
      return `${n(d.screens, "screen")} · ${n(d.endings.good + d.endings.bad + d.endings.neutral, "ending")}`;
    case "screens":
      return `${d.written} written`;
    case "art":
      return `${d.picked} picked`;
    case "cast":
      return `${d.cast} of ${d.roles} cast`;
    case "lines":
      return `${d.voiced} of ${d.lines} voiced`;
    case "playable":
      return "playable";
  }
}

export function overviewGame(v: RoomView): OverviewGame {
  const g = v.game;
  const d = v.departments;
  const at = stageIndex(v.stage);
  const waits = waitsOf(v);
  const cells = GAME_STAGES.map((s, i): StageCell => {
    const state = v.stage === "playable" || i < at ? "done" : i === at ? "now" : "ahead";
    return { stage: s, at: state, ...(state === "ahead" ? {} : { made: madeOf(v, s) }), waits: state === "ahead" ? [] : waits[s] };
  });
  // Only what can be acted on now: a stage ahead of the game waits on the ones before it (no take before a voice).
  const all = cells.flatMap((c) => c.waits);
  const owner = v.readOnly === undefined ? undefined : (v.readOnly.ownerName ?? v.readOnly.owner);
  const start = v.screens.find((s) => s.id === g.start);
  const cover = pictureUrl(start?.picture);
  const concept = g.concepts.find((c) => c.picked === true) ?? g.concepts[0];
  const room = new Map(v.screens.map((s) => [s.id, s]));
  const endingFaces = g.screens
    .flatMap((s): EndingFace[] => {
      if (s.ending === undefined) return [];
      const src = pictureUrl(room.get(s.id)?.picture);
      return [{ id: s.id, kind: s.ending.kind, name: s.ending.name, beat: room.get(s.id)?.beat ?? 0, ...(src === undefined ? {} : { src }) }];
    })
    .sort((a, b) => a.beat - b.beat || a.id.localeCompare(b.id));
  return {
    slug: g.slug,
    title: g.title,
    stage: v.stage,
    side: v.side,
    ...(owner === undefined ? {} : { owner }),
    ...(cover === undefined ? { coverAbsent: start?.picture === undefined ? "not drawn" : owner === undefined ? "not on this device" : `drawn on ${owner}` } : { cover }),
    ...(concept === undefined ? {} : { concept: { title: concept.title, look: concept.look, premise: concept.premise, picked: concept.picked === true } }),
    concepts: g.concepts.length,
    screens: d.screens,
    written: d.written,
    drawn: d.drawn,
    picked: d.picked,
    roles: d.roles,
    cast: d.cast,
    lines: d.lines,
    voiced: d.voiced,
    longest: v.longest,
    acts: v.acts.length,
    flags: d.flags,
    findings: v.findings.length,
    endings: Object.fromEntries(ENDING_KINDS.map((k) => [k, d.endings[k]])) as Record<EndingKind, number>,
    endingFaces,
    cells,
    yours: all.filter((w) => w.who === "you"),
    agents: [...all.filter((w) => w.who === "agent"), ...(v.findings.length > 0 ? [{ who: "agent" as const, n: v.findings.length, words: n(v.findings.length, "finding") }] : [])],
    updatedAt: g.updatedAt,
  };
}

/** The posters' order: a game with a picture leads (the lead poster is wide), then the newest. */
export function byPicture(a: OverviewGame, b: OverviewGame): number {
  return (a.cover === undefined ? 1 : 0) - (b.cover === undefined ? 1 : 0) || b.updatedAt.localeCompare(a.updatedAt);
}

/** The pipeline's order: most of the owner's acts waiting first, then the game nearest the start of the road, then
 *  the newest. */
export function byOwnerNeed(a: OverviewGame, b: OverviewGame): number {
  return b.yours.length - a.yours.length || stageIndex(a.stage) - stageIndex(b.stage) || b.updatedAt.localeCompare(a.updatedAt);
}
