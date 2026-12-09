// SAME TITLE, ONE SONG (the owner, 2026-11-23: "check those tracks with identical name to create their items in trees
// and put on sublevel") - the headless organiser behind the agent door's `trees.group_titles`
// (app/_server/mcp/tools/songTrees.ts) and pipeline/song-trees.mts. Read the trees, then for every title two or
// more music tracks share (../songTrees/build.ts titleKey: case and spaces do not count):
//   a song whose root carries that title exists -> every LOOSE track of the title goes under that root;
//   else a member already sits in some song     -> the loose ones go under that member, in its song;
//   else all of them are loose                  -> the eldest starts a song, the rest go under it.
// "Untitled" and its kind are no title and group nothing. Each placed track is a `version` (a person changes the how later). A track already in a song never moves: this
// only files the loose pile. `planTitleGroups` is pure; `groupByTitle` runs the plan through the same acts the screen
// calls (matchTrack, newSongTree: the store lock, the door, one audit event each), stopping at the first refusal.

import { err, ok, type Result } from "@gt/domain/errors";
import type { TrackKey } from "@gt/domain/songTree";

import { matchTrack, newSongTree, readSongTrees, type ActCtx, type SongTreeRead } from "../songTrees.ts";
import { titleKey } from "./build.ts";

/** One step: start a song rooted at `key`, or put `key` under `parent` in `song` (a planned song is `new:<root key>`). */
export type GroupStep =
  | { readonly kind: "new"; readonly key: TrackKey; readonly title: string }
  | { readonly kind: "match"; readonly key: TrackKey; readonly song: string; readonly parent: TrackKey; readonly title: string };

export type GroupPlan = { readonly steps: readonly GroupStep[]; readonly titles: number };

const PLANNED = "new:";
/** A title Suno or a file gives when nobody named the song: sharing one says nothing about being one song. */
const PLACEHOLDER: ReadonlySet<string> = new Set(["untitled", "newsong", "track", "audio"]);

export function planTitleGroups(read: SongTreeRead): GroupPlan {
  const songOf = new Map<TrackKey, string>();
  for (const s of read.songs) {
    songOf.set(s.root, s.id);
    for (const e of s.edges) songOf.set(e.child, s.id);
  }
  const loose = new Set(read.loose.map((l) => l.key));
  const byTitle = new Map<string, TrackKey[]>();
  for (const t of Object.values(read.tracks)) {
    if (!loose.has(t.key) && !songOf.has(t.key)) continue;
    const k = titleKey(t.title);
    if (k === "" || PLACEHOLDER.has(k)) continue;
    byTitle.set(k, [...(byTitle.get(k) ?? []), t.key]);
  }
  const age = (k: TrackKey): string => read.tracks[k]?.createdAt ?? "";
  const steps: GroupStep[] = [];
  let titles = 0;
  for (const [k, keys] of [...byTitle].sort(([a], [b]) => a.localeCompare(b))) {
    const free = keys.filter((x) => loose.has(x)).sort((a, b) => age(a).localeCompare(age(b)) || a.localeCompare(b));
    if (keys.length < 2 || free.length === 0) continue;
    const title = read.tracks[free[0]!]!.title;
    const rooted = read.songs.find((s) => titleKey(read.tracks[s.root]?.title ?? s.title) === k);
    const member = keys.filter((x) => songOf.has(x)).sort((a, b) => age(a).localeCompare(age(b)))[0];
    let song: string;
    let parent: TrackKey;
    let rest: readonly TrackKey[];
    if (rooted !== undefined) [song, parent, rest] = [rooted.id, rooted.root, free];
    else if (member !== undefined) [song, parent, rest] = [songOf.get(member)!, member, free];
    else {
      [song, parent, rest] = [`${PLANNED}${free[0]!}`, free[0]!, free.slice(1)];
      steps.push({ kind: "new", key: parent, title });
    }
    for (const key of rest) steps.push({ kind: "match", key, song, parent, title });
    titles++;
  }
  return { steps, titles };
}

const opId = (): string => `grp-${crypto.randomUUID().replace(/-/g, "")}`;

export type GroupResult = { readonly plan: GroupPlan; readonly done: number; readonly applied: boolean };

/** Plan, and with `apply` run it; a refusal stops the run and names the step, the steps before it stay done. */
export async function groupByTitle(opts: { readonly apply: boolean; readonly ctx?: ActCtx }): Promise<Result<GroupResult>> {
  const read = await readSongTrees();
  if (!read.ok) return read;
  const plan = planTitleGroups(read.value);
  if (!opts.apply) return ok({ plan, done: 0, applied: false });
  const ctx = opts.ctx ?? {};
  const started = new Map<string, string>();
  let done = 0;
  for (const s of plan.steps) {
    if (s.kind === "new") {
      const r = await newSongTree({ key: s.key, opId: opId() }, ctx);
      if (!r.ok) return err(r.error.code, `${s.title}: ${s.key} could not start a song after ${done} of ${plan.steps.length} steps: ${r.error.message}`);
      started.set(`${PLANNED}${s.key}`, r.value.tree);
    } else {
      const tree = started.get(s.song) ?? s.song;
      const r = await matchTrack({ key: s.key, tree, parent: s.parent, how: "version", opId: opId() }, ctx);
      if (!r.ok) return err(r.error.code, `${s.title}: ${s.key} could not go under ${s.parent} after ${done} of ${plan.steps.length} steps: ${r.error.message}`);
    }
    done++;
  }
  return ok({ plan, done, applied: true });
}
