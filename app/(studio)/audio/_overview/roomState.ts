// WHAT IS IN EACH ROOM NOW (spark audio-compose-unify WP1): the overview card's foot, built from the rooms' own
// stores by ./read.ts. Pure - the reads hand in rows, these functions say them - so every state's words are tested
// without a store. A state is a count, the newest piece of work, or the work's honest absence; a room whose read
// failed has NO state (the card draws no foot), never a guess and never a fixture.
import { releaseKind, type Release } from "@gt/domain/release";

import type { Section } from "../_audio/desk.ts";

export type RoomState =
  | { readonly kind: "count"; readonly value: number; readonly label: string }
  | { readonly kind: "latest"; readonly title: string; readonly meta: string }
  | { readonly kind: "none"; readonly label: string };

export type Room = Exclude<Section, "overview">;
export type RoomStates = Readonly<Partial<Record<Room, RoomState>>>;

/** The words each room says when it holds nothing yet: the work is the subject, never the room. */
export const ABSENT: Readonly<Record<Room, string>> = {
  compose: "no conversation yet",
  cover: "no cover yet",
  hunt: "no open hunt",
  arrange: "no final take yet",
  songlab: "no open match",
  rubric: "nothing to score",
  strengths: "no provider at three takes yet",
  lessons: "no signed lesson yet",
  batch: "no batch yet",
  release: "no release yet",
};

const none = (room: Room): RoomState => ({ kind: "none", label: ABSENT[room] });
const count = (value: number, label: string): RoomState => ({ kind: "count", value, label });

/** How long since `at`, coarse: minutes under an hour, hours under a day, days after; "" for an unreadable instant. */
export function age(at: string, nowMs: number): string {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((nowMs - t) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** Compose: the newest conversation by its title, its answers and how long since it moved. */
export function composeState(newest: { readonly title: string; readonly answers: number; readonly at: string } | null, nowMs: number): RoomState {
  if (newest === null) return none("compose");
  const when = age(newest.at, nowMs);
  return { kind: "latest", title: newest.title, meta: [plural(newest.answers, "answer", "answers"), when].filter((x) => x !== "").join(" · ") };
}

/** Cover: the covers waiting on an ear; with none waiting, the newest cover and where it stands. */
export function coverState(covers: readonly { readonly title: string; readonly state: string }[]): RoomState {
  const judging = covers.filter((c) => c.state === "judging").length;
  if (judging > 0) return count(judging, "judging");
  const newest = covers[0];
  return newest === undefined ? none("cover") : { kind: "latest", title: newest.title, meta: newest.state };
}

/** Hunt: the hunts of this kind no take has been crowned in. */
export function huntState(hunts: readonly { readonly nodes: readonly { readonly winner: boolean }[] }[]): RoomState {
  const open = hunts.filter((h) => !h.nodes.some((n) => n.winner)).length;
  return open > 0 ? count(open, open === 1 ? "open hunt" : "open hunts") : none("hunt");
}

/** How many providers hold at least `floor` judged takes of `kind` - the rows lib/sound/insights.ts
 *  `computeInsights` counts (no fixture, no bare version, which `skip` names), grouped by provider. */
export function providersAtFloor<R extends { readonly kind: string; readonly provider: string; readonly origin: string }>(rows: readonly R[], kind: string, skip: (r: R) => boolean, floor: number): number {
  const by = new Map<string, number>();
  for (const r of rows) if (r.kind === kind && r.origin !== "fixture" && !skip(r)) by.set(r.provider, (by.get(r.provider) ?? 0) + 1);
  return [...by.values()].filter((n) => n >= floor).length;
}

/** Strengths: the providers whose judged takes of this kind reach the floor a rate is printed from. */
export function strengthsState(providersAtFloor: number): RoomState {
  return providersAtFloor > 0 ? count(providersAtFloor, providersAtFloor === 1 ? "provider" : "providers") : none("strengths");
}

/** Lessons: the signed lessons of this kind. */
export function lessonsState(signed: number): RoomState {
  return signed > 0 ? count(signed, "signed") : none("lessons");
}

/** Batch: the newest batch by its brief's first words, how many it asked for and its age. A music batch is N Suno
 *  drafts (a draft is not a take: Suno answers it with its own clips), an sfx batch N clips: the unit is said. */
export function batchState(newest: { readonly words: string; readonly units: number; readonly at: number | null } | null, kind: "music" | "sfx", nowMs: number): RoomState {
  if (newest === null) return none("batch");
  const when = newest.at === null ? "" : age(new Date(newest.at).toISOString(), nowMs);
  const units = kind === "music" ? plural(newest.units, "draft", "drafts") : plural(newest.units, "clip", "clips");
  return { kind: "latest", title: newest.words === "" ? "untitled" : newest.words, meta: [units, when].filter((x) => x !== "").join(" · ") };
}

/** Releases: the newest release by its title, then single/EP/album and its status. */
export function releaseState(newest: Pick<Release, "title" | "tracks" | "status"> | null): RoomState {
  if (newest === null) return none("release");
  const kind = releaseKind(newest.tracks);
  return { kind: "latest", title: newest.title.trim() === "" ? "untitled" : newest.title, meta: `${kind === "ep" ? "EP" : kind} · ${newest.status}` };
}
