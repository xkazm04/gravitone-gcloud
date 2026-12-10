import { randomBytes } from "node:crypto";

import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import { GAME_MAX, gameStageOf, type Game, type GameConcept, type Screen } from "@gt/domain/game";
import { parseConcept, parseGame, parseProposal, parseScreen } from "@gt/domain/game.schema";
import { POSES } from "@gt/domain/gameStaging";
import { validateGame } from "@gt/domain/gameValidate";

import { askArt, askLines, type GameAsk } from "../../../../lib/games/jobs.ts";
import { auditionAll } from "../../../../lib/games/audition.ts";
import { keptPromises } from "../../../../lib/games/promises.ts";
import { mutateGame, type Saved } from "../../../../lib/games/store.ts";
import { DESTROYS, defineOp, WRITES, type McpToolSpec, type Obj } from "../op.ts";
import { itemArg, objectArg } from "./gamesItems.ts";
import { agentLocations, agentRoles, agentScreens, gameView, GAMES_OPS_FAMILY, mergeScreens, mergeTests, screenIdArg, slugArg } from "./gamesShape.ts";

// THE `games` WRITES AND ASKS (spark games WP2; the reads and the relay are ./games.ts). Every write goes through
// the store (lib/games/store.ts), which reads it through the game door and answers the validator's findings; the
// agent is told what the graph lacks, never refused for it. What the agent may not touch - a picked concept, a
// drawn picture, a recorded take, a cast voice - is held by ./gamesShape.ts.
//
// Every write is one mutateGame (spark game-engine E1-0): what the agent may touch is judged on the game as it is under
// its lock, and written there, so an owner's pick or edit and a job's landing are never written over.
//
// THE ASKS PRICE AND STOP. ask_art and ask_lines answer lib/games/jobs.ts's receipt; confirmAsk is not imported
// here, and no op launches one: the owner confirms in the app. An ask is priced on the door's own store (deps).

const CONCEPTS = 3;
const OPTIONS = 3;
const SCREENS_MAX = 200;

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";
const mintProposalId = (nowMs: number): string => `bp-${nowMs.toString(36)}-${[...randomBytes(4)].map((b) => BASE36[b % 36] ?? "0").join("")}`;

/** Every write here is the agent's op, kept on its history row (lib/games/history.ts). */
const AGENT = (act: string) => ({ by: { kind: "agent", act } }) as const;

/** Every write answers what the owner holds the story to (tiger L1: the kept promises, lib/games/promises.ts), so a fix that
 *  would break one is seen before the next check proves it. */
const saved = (s: Saved, extra: Obj = {}): Obj => {
  const promises = keptPromises(s.game);
  return { slug: s.game.slug, stage: gameStageOf(s.game), findings: s.findings, ...(s.back === undefined ? {} : { keptForOwner: s.back }), ...(promises.length === 0 ? {} : { promises }), ...extra, view: gameView(s.game.slug) };
};

/** Every write but the concepts (`write` whole: screens, flags, roles, locations, tests, start, mechanics, world) and every
 *  branch proposal waits on the owner's pick of a concept. The agent nominates one; mechanics can come with `create`. */
function picked(g: Game): Result<GameConcept> {
  const c = g.concepts.find((x) => x.picked === true);
  return c === undefined
    ? err("refused", `${g.slug}: the owner has not picked a concept yet, and every write but write_concepts waits on the pick; nominate one for the owner (a template's mechanics come with create)`)
    : ok(c);
}

function screensOf(raws: readonly unknown[]): Result<readonly Screen[]> {
  const out: Screen[] = [];
  for (const raw of raws) {
    const s = parseScreen(raw);
    if (!s.ok) return s;
    out.push(s.value);
  }
  return ok(out);
}

const conceptsIn = z.array(itemArg("concept")).length(CONCEPTS);
const scopeArt = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cast") }).strict(),
  z.object({ kind: z.literal("locations") }).strict(),
  z.object({ kind: z.literal("screens"), screenIds: z.array(screenIdArg).min(1).max(SCREENS_MAX).optional() }).strict(),
  z.object({ kind: z.literal("portraits"), roleIds: z.array(z.string().min(1).max(64)).min(1).max(24).optional(), poses: z.array(z.enum(POSES)).min(1).max(POSES.length).optional() }).strict(),
]);
const scopeLines = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("uncovered"), screenIds: z.array(screenIdArg).min(1).max(SCREENS_MAX).optional() }).strict(),
  z.object({ kind: z.literal("line"), screenId: screenIdArg, lineId: z.string().min(1).max(64) }).strict(),
]);

const asked = (r: Result<GameAsk>, slug: string): Result<Obj> => (r.ok ? ok({ ask: r.value, view: gameView(slug) }) : r);

export const GAMES_WRITE_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "write_concepts",
    title: "Write three concepts",
    description: "Set a game's three concepts (id, title, premise, look, roles {name, card}), replacing any unpicked ones. Picking one is the owner's; once picked, the concepts are settled.",
    input: z.object({ slug: slugArg, concepts: conceptsIn }).strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, concepts }) => {
      const out: GameConcept[] = [];
      for (const raw of concepts) {
        const c = parseConcept(raw);
        if (!c.ok) return c;
        if (c.value.picked === true) return err("refused", `${c.value.id}: picking a concept is the owner's; leave \`picked\` out`);
        if (out.some((x) => x.id === c.value.id)) return err("invalid", `concept id ${c.value.id} repeats; three concepts need three ids`);
        out.push(c.value);
      }
      const w = await mutateGame(slug, (g) => {
        const done = g.concepts.find((c) => c.picked === true);
        return done === undefined ? ok({ ...g, concepts: out }) : err("refused", `${slug}: the owner picked ${done.id} (${done.title}); the concepts are settled`);
      }, AGENT("concepts"));
      return w.ok ? ok(saved(w.value, { concepts: out.map((c) => c.id) })) : w;
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "write",
    title: "Write the graph",
    description: "Write a game after the owner's pick: screens or tests (saved walks) by id; the whole flags, roles or locations list; start; mechanics or world (whole, null: none). Answers the validator's findings; fix them, write again.",
    input: z
      .object({
        slug: slugArg,
        start: screenIdArg.optional(),
        flags: z.array(itemArg("flag")).max(64).optional(),
        roles: z.array(itemArg("role")).max(24).optional(),
        locations: z.array(itemArg("location")).max(64).optional(),
        screens: z.array(itemArg("screen")).min(1).max(SCREENS_MAX).optional(),
        tests: z.array(itemArg("test")).min(1).max(GAME_MAX.tests).optional(),
        // The mechanics the agent proposes, whole (the game door reads them); null switches every one off. The owner's
        // Rules desk writes after it, and the later write is what holds.
        mechanics: z.union([objectArg("mechanics"), z.null()]).optional(),
        // The world live scenes are written in (mechanics `world`, spark dating-sim): tone and limits, whole; null clears it.
        world: z.union([objectArg("world"), z.null()]).optional(),
      })
      .strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, start, flags, roles, locations, screens, tests, mechanics, world }) => {
      if (screens === undefined && start === undefined && flags === undefined && roles === undefined && locations === undefined && tests === undefined && mechanics === undefined && world === undefined)
        return err("invalid", "games write: send screens, flags, roles, locations, tests, mechanics, world or start");
      const written = (screens ?? []).map((x) => String((x as { id?: unknown } | null)?.id));
      const w = await mutateGame(slug, (g) => {
        const p = picked(g);
        if (!p.ok) return p;
        const raws = agentScreens(g, screens ?? []);
        if (!raws.ok) return raws;
        const rs = roles === undefined ? ok(undefined) : agentRoles(g, roles);
        if (!rs.ok) return rs;
        const ls = locations === undefined ? ok(undefined) : agentLocations(g, locations);
        if (!ls.ok) return ls;
        const sc = screensOf(raws.value);
        if (!sc.ok) return sc;
        const ts = tests === undefined ? ok(undefined) : mergeTests(g, tests);
        if (!ts.ok) return ts;
        const { mechanics: _held, world: _heldWorld, ...rest } = g;
        const mech = mechanics === undefined ? g.mechanics : mechanics === null || Object.keys(mechanics).length === 0 ? undefined : mechanics;
        const wld = world === undefined ? g.world : (world ?? undefined);
        return parseGame({
          ...rest,
          ...(mech === undefined ? {} : { mechanics: mech }),
          ...(wld === undefined ? {} : { world: wld }),
          ...(start === undefined ? {} : { start }),
          ...(flags === undefined ? {} : { flags }),
          ...(rs.value === undefined ? {} : { roles: rs.value }),
          ...(ls.value === undefined ? {} : { locations: ls.value }),
          ...(ts.value === undefined ? {} : { tests: ts.value }),
          screens: mergeScreens(g.screens, sc.value),
        });
      }, AGENT("write"));
      return w.ok ? ok(saved(w.value, { written })) : w;
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "remove_screens",
    title: "Remove screens",
    description: "Remove screens the agent wrote (ids, up to 50). The start screen, and a screen with a picture or a recorded take, are refused. Choices left pointing at them come back as findings.",
    input: z.object({ slug: slugArg, ids: z.array(screenIdArg).min(1).max(50) }).strict(),
    annotations: DESTROYS,
    writes: true,
    run: async ({ slug, ids }) => {
      const drop = new Set(ids);
      const w = await mutateGame(slug, (g) => {
        for (const id of ids) {
          const s = g.screens.find((x) => x.id === id);
          if (s === undefined) return err("not-found", `${slug} has no screen ${id}`);
          if (g.start === id) return err("refused", `${id} is the start screen; write another start first`);
          if ((s.image?.variants.length ?? 0) > 0) return err("refused", `${id} has drawn pictures; removing it is the owner's`);
          if (s.lines.some((l) => l.takes.length > 0)) return err("refused", `${id} has recorded takes; removing it is the owner's`);
        }
        return ok({ ...g, screens: g.screens.filter((s) => !drop.has(s.id)) });
      }, AGENT("remove_screens"));
      return w.ok ? ok(saved(w.value, { removed: ids })) : w;
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "propose_branches",
    title: "Propose three branches",
    description: "Propose three continuations from one screen (options: 3 lists of 1..12 screens). Answers each option's findings and search delta; pairs: true adds every pair's (or Keep's conflict). Keeping is the owner's.",
    input: z.object({ slug: slugArg, from: screenIdArg, options: z.array(z.array(z.unknown()).min(1).max(12)).length(OPTIONS), pairs: z.boolean().optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, from, options, pairs }) => {
      const proposalId = mintProposalId(Date.now());
      const w = await mutateGame(slug, (g) => {
        const p = picked(g);
        if (!p.ok) return p;
        if (!g.screens.some((s) => s.id === from)) return err("not-found", `${slug} has no screen ${from} to branch from`);
        const opts: (readonly unknown[])[] = [];
        for (const o of options) {
          const a = agentScreens(g, o);
          if (!a.ok) return a;
          opts.push(a.value);
        }
        const bp = parseProposal({ id: proposalId, from, options: opts });
        // The door asks this of the game's screens, not of its proposals: said here, not when the owner keeps one.
        const back = bp.ok ? bp.value.options.flat().find((s) => g.retired?.includes(s.id) === true) : undefined;
        if (back !== undefined) return err("invalid", `${back.id} was removed from ${slug}, and a removed screen's id is not used again`);
        return bp.ok ? ok({ ...g, proposals: [...(g.proposals ?? []), bp.value] }) : bp;
      }, AGENT("propose_branches"));
      if (!w.ok) return w;
      const bp = w.value.game.proposals?.find((x) => x.id === proposalId);
      if (bp === undefined) return err("internal", `${slug} was saved without the proposal ${proposalId}`);
      const asIfKept = bp.options.map((o) => ({ screens: o.map((s) => s.id), findings: validateGame({ ...w.value.game, screens: mergeScreens(w.value.game.screens, o) }) }));
      // tiger S1: each option, and the pairs asked for or touching one choice, as Keep would write them (lib/games/audition.ts).
      const heard = await auditionAll(w.value.game, bp.id, pairs === true ? { pairs: true } : {});
      const auditions = heard.ok ? heard.value.map(({ kept, ...a }) => ({ options: kept.map((k) => k + 1), ...a })) : [];
      return ok(saved(w.value, { proposalId: bp.id, from, options: asIfKept, auditions }));
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "ask_art",
    title: "Price the pictures",
    description: "Price pictures: scope cast (sheets), locations (plates), screens (3 variants each; screenIds or every unpicked one) or portraits (missing poses; naming roleIds and poses redraws them). Answers the receipt; the owner confirms it.",
    input: z.object({ slug: slugArg, scope: scopeArt }).strict(),
    annotations: WRITES,
    writes: true,
    run: ({ slug, scope }, ctx) => {
      const k = ctx.deps.store();
      return k.ok ? asked(askArt(slug, scope, { store: k.value, actor: ctx.agent.actor }), slug) : k;
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "ask_lines",
    title: "Price the lines",
    description: "Price voiced lines in the roles' cast voices: scope uncovered (every line with no take; screenIds to narrow) or line (one screenId + lineId, a new take). Answers the receipt; the owner confirms it.",
    input: z.object({ slug: slugArg, scope: scopeLines }).strict(),
    annotations: WRITES,
    writes: true,
    run: ({ slug, scope }, ctx) => {
      const k = ctx.deps.store();
      return k.ok ? asked(askLines(slug, scope, { store: k.value, actor: ctx.agent.actor }), slug) : k;
    },
  }),
];
