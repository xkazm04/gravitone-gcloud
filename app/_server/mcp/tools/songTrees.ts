import { z } from "zod";

import { ok, type Result } from "@gt/domain/errors";
import { TRACK_HOWS, type TrackKey } from "@gt/domain/songTree";

import { defineOp, READS, WRITES, type McpToolSpec, type Obj, type ToolCtx } from "../op.ts";

// THE MUSIC RUBRIC'S SONG TREES ON THE AGENT DOOR (the owner, 2026-11-23: "a headless API for organizing tracks into
// the trees"): `gt_trees` with five ops, or one tool each. The ops are the lib functions the screen's Server Actions
// call (lib/sound/songTrees.ts readSongTrees / matchTrack / newSongTree / unmatchTrack; ./songTrees/group.ts for
// the same-title pass), with the token's actor, so an agent's placement reads on /audio?s=rubric exactly as a
// person's - one audit event per act, the store lock, the domain door. Nothing here scores a track or spends.
// A track key is `take:<id>` or `clip:<id>`; a song id is `st-<12 hex>` or `derived:<root key>`.

const VIEW = "/audio?s=rubric";
const key = z
  .string()
  .trim()
  .regex(/^(take|clip):[A-Za-z0-9_-]{1,80}$/, "a track key is take:<id> or clip:<id>")
  .transform((k) => k as TrackKey);
const song = z.string().trim().min(1).max(120);
const opId = (): string => `mcp-${crypto.randomUUID().replace(/-/g, "")}`;
const lib = () => import("../../../../lib/sound/songTrees.ts");
const actorOf = (ctx: ToolCtx) => ({ actor: ctx.agent.actor });
const answered = <T extends object>(r: Result<T>): Result<Obj> => (r.ok ? ok({ ...r.value, view: VIEW }) : r);

export const TREES_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: "trees",
    op: "read",
    title: "Song trees",
    description: "The music song trees: each song's tracks under their parents with the how, and the loose tracks with their same-title suggestions. `q` filters by title.",
    input: z.object({ q: z.string().trim().min(1).max(80).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async (a) => {
      const r = await (await lib()).readSongTrees();
      if (!r.ok) return r;
      const { tracks, songs, loose } = r.value;
      const q = a.q?.toLowerCase();
      const named = (k: TrackKey): boolean => q === undefined || (tracks[k]?.title.toLowerCase().includes(q) ?? false);
      const track = (k: TrackKey) => {
        const t = tracks[k];
        return t === undefined ? { key: k } : { key: k, title: t.title, provider: t.provider, createdAt: t.createdAt, ratings: t.ratings };
      };
      return ok({
        songs: songs.filter((s) => named(s.root) || s.edges.some((e) => named(e.child))).map((s) => ({ id: s.id, title: s.title, root: track(s.root), members: s.edges.map((e) => ({ ...track(e.child), parent: e.parent, how: e.how })) })),
        loose: loose.filter((l) => named(l.key)).map((l) => ({ ...track(l.key), suggestions: l.suggestions })),
        view: VIEW,
      });
    },
  }),
  defineOp({
    family: "trees",
    op: "match",
    title: "Place a track",
    description: "Put a track under a parent track in a song, with how it came from it. A placed track moves with its branch; a song's root does not move.",
    input: z.object({ key, song, parent: key, how: z.enum(TRACK_HOWS) }).strict(),
    annotations: WRITES,
    writes: true,
    run: async (a, ctx) => answered(await (await lib()).matchTrack({ key: a.key, tree: a.song, parent: a.parent, how: a.how, opId: opId() }, actorOf(ctx))),
  }),
  defineOp({
    family: "trees",
    op: "new_tree",
    title: "Start a song",
    description: "Start a song with this track as its root (it leaves any song it was in; its children move up there).",
    input: z.object({ key, title: z.string().trim().min(1).max(80).optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: async (a, ctx) => answered(await (await lib()).newSongTree({ key: a.key, ...(a.title === undefined ? {} : { title: a.title }), opId: opId() }, actorOf(ctx))),
  }),
  defineOp({
    family: "trees",
    op: "unmatch",
    title: "Send a track back",
    description: "Send a placed track back to the loose pile; its children move up to its parent.",
    input: z.object({ key }).strict(),
    annotations: WRITES,
    writes: true,
    run: async (a, ctx) => answered(await (await lib()).unmatchTrack({ key: a.key, opId: opId() }, actorOf(ctx))),
  }),
  defineOp({
    family: "trees",
    op: "group_titles",
    title: "Group same titles",
    description: "File loose tracks that share a title: under the song rooted at that title, or a placed namesake; else the eldest starts a song. apply=false (default) answers the plan only.",
    input: z.object({ apply: z.boolean().optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: async (a, ctx) => {
      const { groupByTitle } = await import("../../../../lib/sound/songTrees/group.ts");
      const r = await groupByTitle({ apply: a.apply === true, ctx: actorOf(ctx) });
      return r.ok ? ok({ applied: r.value.applied, done: r.value.done, titles: r.value.plan.titles, steps: r.value.plan.steps, view: VIEW }) : r;
    },
  }),
];
