import { z } from "zod";

import { err, ok } from "@gt/domain/errors";
import { gameStageOf } from "@gt/domain/game";
import { TURN_ID_RE } from "@gt/domain/game.schema";
import { validateGame } from "@gt/domain/gameValidate";

import { MECHANIC_TEMPLATES } from "@gt/domain/gameMechanics";

import { setMechanics } from "../../../../lib/games/rules.ts";
import { createGame, listGames, ownedOf, readGame } from "../../../../lib/games/store.ts";
import { defineOp, READS, WRITES, type McpToolSpec, type ToolCtx } from "../op.ts";
import { gameView, GAMES_OPS_FAMILY, guard, lookRead, outlineOf, screenIdArg, screensRead, shellRead, slugArg } from "./gamesShape.ts";
import { GAMES_CAST_OPS } from "./gamesCast.ts";
import { GAMES_CHECK_OPS } from "./gamesCheck.ts";
import { GAMES_JOINS_OPS } from "./gamesJoins.ts";
import { GAMES_LOOK_OPS } from "./gamesLook.ts";
import { GAMES_RUNS_OPS } from "./gamesRuns.ts";
import { GAMES_STAGE_OPS } from "./gamesStage.ts";
import { GAMES_WRITE_OPS } from "./gamesWrite.ts";

// DECISION-STORY GAMES ON THE AGENT DOOR (spark games WP2): `gt_games` + op, or `gt_games_<op>`. An outside agent
// (/game-agent, .claude/skills/game-agent/SKILL.md) sets up and drives one game: it reads the owner's words with
// `inbox`, acts, and answers with `turn` (the relay, lib/games/relay.ts). This file holds the conversation and the
// reads; the writes and the asks are ./gamesWrite.ts, staging alone is ./gamesStage.ts, casting is ./gamesCast.ts, the state
// search is ./gamesCheck.ts, a dating game's live runs and trial reports ./gamesRuns.ts.
//
// THE OWNER'S ACTS ARE NOT OPS. Picking one of the three concepts, keeping a branch proposal, picking a picture
// or a voice, marking a candidate and confirming a receipt (lib/games/jobs.ts confirmAsk) are the owner's: there is no op for any of them, in
// either projection, and tests/next-server/games-mcp.test.ts holds that. An ask answers a receipt and stops. The agent may
// NOMINATE a concept (`nominate`, spark crossfire WP6): a turn in the thread the concepts step shows beside its pick
// buttons, so the owner confirms with the button they already have; nothing is written on the game.
//
// THE LOOK (WP-L1) is read whole but for the shells' stylesheets (`shell` answers one, or the guide): the proposals, the
// owner's tuned HUDs (each naming its `parent`) and the picks, so the agent proposes against what the owner kept.
// Picking, keeping and dropping are the owner's acts; proposing three is the agent's (`look_propose`, ./gamesLook.ts,
// WP-L2).
//
// TOOL-RESULT ECONOMY: a 300-screen game is large, so `read` answers a compact outline (where each screen's
// choices lead, the flags they read and write, its lines and picture) and the full screens only for the ids asked.
//
// Its own family: the read and launch descriptions are at the 240-character limit (../projection.ts).

/** The most outline rows one read answers (bounded enumeration); GAME_MAX.screens is 2000. */
export const OUTLINE_MAX = 500;
const FULL_MAX = 50;
/** A nomination's reason; the turn it files holds 2000 characters. */
const NOMINATE_WHY_MAX = 600;
const TEMPLATE_IDS = MECHANIC_TEMPLATES.map((t) => t.id) as [string, ...string[]];

const kernel = (ctx: ToolCtx) => ctx.deps.store();

const GAMES_READ_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "inbox",
    title: "Games inbox (long-poll)",
    description: "Wait up to waitS (0..25) s for the owner's words on one game (slug) or any, newer than after (none given: the unanswered ones). Answers says {slug, turnId, text, focus?, walk?} (walk: replay it first) and next (pass it back as after).",
    input: z.object({ slug: slugArg.optional(), after: z.string().regex(/^\d{1,15}$/).optional(), waitS: z.number().int().min(0).max(25).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async (a, ctx) => {
      const s = kernel(ctx);
      if (!s.ok) return s;
      const { gameInbox } = await import("../../../../lib/games/relay.ts");
      const r = await gameInbox(s.value, a);
      return r.ok ? ok({ says: r.value.says, next: r.value.next }) : r;
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "turn",
    title: "Answer on a game",
    description: "Answer the owner on a game: text, replyTo = the say's turnId, and what the turn changed (screens, proposalId, receiptId). A bad envelope refuses the whole turn. check:true appends nothing.",
    input: z
      .object({
        slug: slugArg,
        turnId: z.string().regex(TURN_ID_RE).optional(),
        replyTo: z.string().regex(TURN_ID_RE).optional(),
        text: z.string().trim().min(1).max(2000),
        screens: z.array(screenIdArg).max(200).optional(),
        proposalId: z.string().min(1).max(64).optional(),
        receiptId: z.string().min(1).max(80).optional(),
        check: z.boolean().optional(),
      })
      .strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ check, ...turn }, ctx) => {
      const s = kernel(ctx);
      if (!s.ok) return s;
      const g = await guard(() => readGame(turn.slug));
      if (!g.ok) return g;
      const { appendGameTurn } = await import("../../../../lib/games/relay.ts");
      const r = appendGameTurn(s.value, turn, ctx.agent.actor, check);
      if (!r.ok) return r;
      return ok({ slug: r.value.slug, turnId: r.value.turnId, ...(check === true ? { checked: true, appended: false } : { appended: true }), view: gameView(r.value.slug) });
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "list",
    title: "Games",
    description: "Every game folder, newest first: slug, title, screen count and updatedAt.",
    input: z.object({ limit: z.number().int().min(1).max(200).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async ({ limit }) => {
      const r = await guard(() => listGames());
      if (!r.ok) return r;
      const max = limit ?? 50;
      return ok({ games: r.value.slice(0, max), ...(r.value.length > max ? { truncated: true } : {}) });
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "read",
    title: "Read a game",
    description: "A game: stage, mechanics, world, concepts, flags, roles, locations, outline (offset, limit<=500), proposals, look, findings. screens = ids (<=50): only those, whole, with pictures and recorded lines. shell = guide or a shell id: only that.",
    input: z
      .object({
        slug: slugArg,
        screens: z.array(screenIdArg).max(FULL_MAX).optional(),
        offset: z.number().int().min(0).optional(),
        shell: z.string().min(1).max(64).optional(),
        limit: z.number().int().min(1).max(OUTLINE_MAX).optional(),
      })
      .strict(),
    annotations: READS,
    writes: false,
    run: async ({ slug, screens, offset, limit, shell }) => {
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const g = r.value;
      if (shell !== undefined) return shellRead(g, shell);
      if (screens !== undefined && screens.length > 0) return ok(screensRead(g, new Set(screens)));
      const owned = await guard(() => ownedOf(g));
      if (!owned.ok) return owned;
      const from = offset ?? 0;
      const to = from + (limit ?? OUTLINE_MAX);
      return ok({
        slug: g.slug,
        title: g.title,
        stage: gameStageOf(g),
        ...(g.mechanics === undefined ? {} : { mechanics: g.mechanics }),
        ...(g.world === undefined ? {} : { world: g.world }),
        ...(g.start === undefined ? {} : { start: g.start }),
        concepts: g.concepts,
        flags: g.flags,
        roles: g.roles,
        ...(g.narrator === undefined ? {} : { narrator: g.narrator }),
        locations: g.locations,
        screenCount: g.screens.length,
        outline: g.screens.slice(from, to).map(outlineOf),
        ...(to < g.screens.length ? { truncated: true, next: to } : {}),
        proposals: (g.proposals ?? []).map((p) => ({ id: p.id, from: p.from, options: p.options.map((o) => o.map((s) => s.id)), ...(p.kept === undefined ? {} : { kept: p.kept }) })),
        ...(g.look === undefined ? {} : { look: lookRead(g.look) }),
        // The sound a screen may name, the walks `check` plays, and the ids no new screen may take.
        ...(g.tracks === undefined ? {} : { tracks: g.tracks.map(({ id, name, kind, seconds }) => ({ id, name, kind, seconds })) }),
        ...(g.tests === undefined ? {} : { tests: g.tests }),
        ...(g.retired === undefined ? {} : { retired: g.retired }),
        ...(owned.value.length === 0 ? {} : { owned: owned.value }),
        findings: validateGame(g),
        updatedAt: g.updatedAt,
        view: gameView(g.slug),
      });
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "create",
    title: "Create a game",
    description: `Create an empty game at the concepts stage: slug (a-z, 0-9, -), a working title, template? (${TEMPLATE_IDS.join(", ")}: its mechanics switched on now, as the New-game form does). A slug that exists is a conflict.`,
    input: z.object({ slug: slugArg, title: z.string().trim().min(1).max(60), template: z.enum(TEMPLATE_IDS).optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, title, template }) => {
      const r = await guard(() => createGame(slug, title));
      if (!r.ok) return r;
      // Mechanics wait on no concept: the New-game form and the Rules desk set them on an unpicked game. The same
      // setMechanics, kept as the agent's on the history row; the owner's Rules desk writes after it.
      const t = MECHANIC_TEMPLATES.find((x) => x.id === template);
      const set = t === undefined ? undefined : await setMechanics(slug, { mechanics: t.mechanics }, { by: { kind: "agent", act: "create" } });
      if (set !== undefined && !set.ok) return set;
      const saved = set === undefined ? r.value : set.value;
      return ok({ slug: saved.game.slug, stage: gameStageOf(saved.game), ...(t === undefined ? {} : { template: t.id, mechanics: Object.keys(saved.game.mechanics ?? {}) }), findings: saved.findings, view: gameView(slug) });
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "nominate",
    title: "Nominate a concept",
    description: "Nominate one of the three concepts for the owner's pick, with why: a turn in the thread shown beside the pick buttons. Picking stays the owner's; every write but write_concepts waits on it.",
    input: z.object({ slug: slugArg, conceptId: z.string().min(1).max(64), why: z.string().trim().min(1).max(NOMINATE_WHY_MAX), replyTo: z.string().regex(TURN_ID_RE).optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, conceptId, why, replyTo }, ctx) => {
      const s = kernel(ctx);
      if (!s.ok) return s;
      const g = await guard(() => readGame(slug));
      if (!g.ok) return g;
      const done = g.value.concepts.find((c) => c.picked === true);
      if (done !== undefined) return err("refused", `${slug}: the owner picked ${done.id} (${done.title}) already`);
      const c = g.value.concepts.find((x) => x.id === conceptId);
      if (c === undefined) return err("not-found", `${slug} has no concept ${conceptId}; write_concepts first`);
      const { appendGameTurn } = await import("../../../../lib/games/relay.ts");
      const text = `I nominate concept ${c.id}, "${c.title}", for your pick: ${why} Picking it is yours.`;
      const t = appendGameTurn(s.value, { slug, text, ...(replyTo === undefined ? {} : { replyTo }) }, ctx.agent.actor);
      return t.ok ? ok({ slug, turnId: t.value.turnId, nominated: c.id, picked: false, view: gameView(slug) }) : t;
    },
  }),
];

/** Every `games` op, in the order the family tool names them. */
export const GAMES_OPS: readonly McpToolSpec[] = [...GAMES_READ_OPS, ...GAMES_WRITE_OPS, ...GAMES_LOOK_OPS, ...GAMES_CAST_OPS, ...GAMES_CHECK_OPS, ...GAMES_STAGE_OPS, ...GAMES_JOINS_OPS, ...GAMES_RUNS_OPS];
