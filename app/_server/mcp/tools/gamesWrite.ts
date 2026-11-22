import { randomBytes } from "node:crypto";

import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import { gameStageOf, type Game, type GameConcept, type Screen } from "@gt/domain/game";
import { parseConcept, parseProposal, parseScreen } from "@gt/domain/game.schema";
import { validateGame } from "@gt/domain/gameValidate";

import { askArt, askLines, type GameAsk } from "../../../../lib/games/jobs.ts";
import { patchScreens, readGame, writeGame, type Saved } from "../../../../lib/games/store.ts";
import { DESTROYS, defineOp, WRITES, type McpToolSpec, type Obj } from "../op.ts";
import { agentLocations, agentRoles, agentScreens, gameView, GAMES_OPS_FAMILY, guard, mergeScreens, screenIdArg, slugArg } from "./gamesShape.ts";

// THE `games` WRITES AND ASKS (spark games WP2; the reads and the relay are ./games.ts). Every write goes through
// the store (lib/games/store.ts), which reads it through the game door and answers the validator's findings; the
// agent is told what the graph lacks, never refused for it. What the agent may not touch - a picked concept, a
// drawn picture, a recorded take, a cast voice - is held by ./gamesShape.ts.
//
// A write that is more than screens is read-merge-write (writeGame), not under one lock with the read: the owner's
// edit landing between the two is lost. S1 has no owner edits but the pick; S2's screen modal needs a
// compare-and-swap on updatedAt in the store (said in the WP2 report).
//
// THE ASKS PRICE AND STOP. ask_art and ask_lines answer lib/games/jobs.ts's receipt; confirmAsk is not imported
// here, and no op launches one: the owner confirms in the app. An ask is priced on the door's own store (deps).

const CONCEPTS = 3;
const OPTIONS = 3;
const SCREENS_MAX = 200;

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";
const mintProposalId = (nowMs: number): string => `bp-${nowMs.toString(36)}-${[...randomBytes(4)].map((b) => BASE36[b % 36] ?? "0").join("")}`;

const saved = (s: Saved, extra: Obj = {}): Obj => ({ slug: s.game.slug, stage: gameStageOf(s.game), findings: s.findings, ...extra, view: gameView(s.game.slug) });

/** The outline and the screens wait on the owner's pick of a concept. */
function picked(g: Game): Result<GameConcept> {
  const c = g.concepts.find((x) => x.picked === true);
  return c === undefined ? err("refused", `${g.slug}: the owner has not picked a concept yet; screens wait on the pick`) : ok(c);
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

const conceptsIn = z.array(z.unknown()).length(CONCEPTS);
const scopeArt = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cast") }).strict(),
  z.object({ kind: z.literal("locations") }).strict(),
  z.object({ kind: z.literal("screens"), screenIds: z.array(screenIdArg).min(1).max(SCREENS_MAX).optional() }).strict(),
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
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const done = r.value.concepts.find((c) => c.picked === true);
      if (done !== undefined) return err("refused", `${slug}: the owner picked ${done.id} (${done.title}); the concepts are settled`);
      const out: GameConcept[] = [];
      for (const raw of concepts) {
        const c = parseConcept(raw);
        if (!c.ok) return c;
        if (c.value.picked === true) return err("refused", `${c.value.id}: picking a concept is the owner's; leave \`picked\` out`);
        if (out.some((x) => x.id === c.value.id)) return err("invalid", `concept id ${c.value.id} repeats; three concepts need three ids`);
        out.push(c.value);
      }
      const w = await guard(() => writeGame({ ...r.value, concepts: out }));
      return w.ok ? ok(saved(w.value, { concepts: out.map((c) => c.id) })) : w;
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "write",
    title: "Write the graph",
    description: "Write a game after the owner's pick: screens inserted or replaced by id, and/or the whole flags, roles or locations list, and start. Answers the validator's findings; fix them and write again.",
    input: z
      .object({
        slug: slugArg,
        start: screenIdArg.optional(),
        flags: z.array(z.unknown()).max(64).optional(),
        roles: z.array(z.unknown()).max(24).optional(),
        locations: z.array(z.unknown()).max(64).optional(),
        screens: z.array(z.unknown()).min(1).max(SCREENS_MAX).optional(),
      })
      .strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, start, flags, roles, locations, screens }) => {
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const g = r.value;
      const p = picked(g);
      if (!p.ok) return p;
      const raws = screens === undefined ? undefined : agentScreens(g, screens);
      if (raws !== undefined && !raws.ok) return raws;
      const written = raws === undefined ? [] : raws.value.map((s) => String((s as { id?: unknown }).id));
      if (start === undefined && flags === undefined && roles === undefined && locations === undefined) {
        if (raws === undefined) return err("invalid", "games write: send screens, flags, roles, locations or start");
        const w = await guard(() => patchScreens(slug, raws.value));
        return w.ok ? ok(saved(w.value, { written })) : w;
      }
      const rs = roles === undefined ? ok(undefined) : agentRoles(g, roles);
      if (!rs.ok) return rs;
      const ls = locations === undefined ? ok(undefined) : agentLocations(g, locations);
      if (!ls.ok) return ls;
      const sc = screensOf(raws?.value ?? []);
      if (!sc.ok) return sc;
      const next = {
        ...g,
        ...(start === undefined ? {} : { start }),
        ...(flags === undefined ? {} : { flags }),
        ...(rs.value === undefined ? {} : { roles: rs.value }),
        ...(ls.value === undefined ? {} : { locations: ls.value }),
        screens: mergeScreens(g.screens, sc.value),
      };
      const w = await guard(() => writeGame(next));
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
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const g = r.value;
      for (const id of ids) {
        const s = g.screens.find((x) => x.id === id);
        if (s === undefined) return err("not-found", `${slug} has no screen ${id}`);
        if (g.start === id) return err("refused", `${id} is the start screen; write another start first`);
        if ((s.image?.variants.length ?? 0) > 0) return err("refused", `${id} has drawn pictures; removing it is the owner's`);
        if (s.lines.some((l) => l.takes.length > 0)) return err("refused", `${id} has recorded takes; removing it is the owner's`);
      }
      const drop = new Set(ids);
      const w = await guard(() => writeGame({ ...g, screens: g.screens.filter((s) => !drop.has(s.id)) }));
      return w.ok ? ok(saved(w.value, { removed: ids })) : w;
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "propose_branches",
    title: "Propose three branches",
    description: "Propose three alternative continuations from one screen (options: 3 lists of 1..12 screens). Each option's findings, as if kept, come back; keeping one or more is the owner's.",
    input: z.object({ slug: slugArg, from: screenIdArg, options: z.array(z.array(z.unknown()).min(1).max(12)).length(OPTIONS) }).strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, from, options }) => {
      const r = await guard(() => readGame(slug));
      if (!r.ok) return r;
      const g = r.value;
      const p = picked(g);
      if (!p.ok) return p;
      if (!g.screens.some((s) => s.id === from)) return err("not-found", `${slug} has no screen ${from} to branch from`);
      const opts: (readonly unknown[])[] = [];
      for (const o of options) {
        const a = agentScreens(g, o);
        if (!a.ok) return a;
        opts.push(a.value);
      }
      const proposal = parseProposal({ id: mintProposalId(Date.now()), from, options: opts });
      if (!proposal.ok) return proposal;
      const bp = proposal.value;
      const w = await guard(() => writeGame({ ...g, proposals: [...(g.proposals ?? []), bp] }));
      if (!w.ok) return w;
      const asIfKept = bp.options.map((o) => ({ screens: o.map((s) => s.id), findings: validateGame({ ...w.value.game, screens: mergeScreens(w.value.game.screens, o) }) }));
      return ok(saved(w.value, { proposalId: bp.id, from, options: asIfKept }));
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "ask_art",
    title: "Price the pictures",
    description: "Price pictures for a game: scope cast (role sheets), locations (plates) or screens (three variants each; screenIds or every unpicked one). Answers the receipt; the owner confirms it.",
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
