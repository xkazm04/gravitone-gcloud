import { z } from "zod";

import { err, ok } from "@gt/domain/errors";
import { NARRATOR, type Game } from "@gt/domain/game";
import { TURN_ID_RE } from "@gt/domain/game.schema";
import { candidateName, SLATE_MAX, type LibraryVoice, type SlateRoundView, type VoiceSlate } from "@gt/domain/voiceSlate";

import { readGame } from "../../../../lib/games/store.ts";
import { defineOp, LAUNCHES, READS, WRITES, type McpToolSpec, type Obj } from "../op.ts";
import { gameView, GAMES_OPS_FAMILY, guard, slugArg } from "./gamesShape.ts";

// THE AGENT CASTS BY PROPOSING (spark game-engine WP-V): `voice_search` reads the Voice Library (free), `cast_propose`
// files a slate for a role or the narrator, `cast_read` answers a round with the owner's marks, so the next slate can
// answer them. What makes a slate valid is @gt/domain/voiceSlate composeSlate, the same for a production's text seat.
//
// NOTHING HERE SPENDS OR DECIDES. Recording a slate is the owner's confirm on its receipt; marking and picking are the
// owner's; none of the three is an op, and lib/producers refuses an agent that reaches for them.
//
// SMALL ON PURPOSE: the slate's shape is in its door's refusals and the skill, not in this family's schema (`lines` and
// `candidates` are published as plain lists); a search row is a dozen short fields, and a clip is never a URL here.

const roleArg = z.string().min(1).max(64);
/** The most of a role's script one read answers. */
const SCRIPT_MAX = 60;

const rowOf = ({ ownerId: _o, category: _c, language: _l, ...v }: LibraryVoice): Obj => v;

function scriptRead(g: Game, roleId: string): Obj {
  const all = g.screens.flatMap((s) => s.lines.filter((l) => l.roleId === roleId).map((l) => ({ screen: s.id, text: l.text, ...(l.direction === undefined ? {} : { direction: l.direction }) })));
  return { script: all.slice(0, SCRIPT_MAX), scriptLines: all.length };
}

/** A round as the agent reads it: who was heard, what the owner said, what a confirm would still buy. */
function roundRead(v: SlateRoundView): Obj {
  return {
    slateId: v.slateId,
    brief: v.brief,
    lines: v.lines,
    candidates: v.candidates.map(({ voices, ...c }) => ({ ...c, voices: voices.map((x) => ({ id: x.id, heard: x.clips.length > 0, ...(x.mark?.verdict === undefined ? {} : { verdict: x.mark.verdict }), ...(x.mark?.words === undefined ? {} : { words: x.mark.words }) })) })),
    state: v.job?.state ?? "waiting for the owner's confirm",
    ...(v.job?.dry === true ? { dry: true } : {}),
    ...(v.job?.error === undefined ? {} : { error: v.job.error }),
    characters: v.bill.characters,
    creditsUsed: v.creditsUsed,
  };
}

const proposedText = (who: string, s: VoiceSlate, characters: number): string => `${who}, slate ${s.n}: ${s.candidates.map(candidateName).join(" · ")}. ${characters.toLocaleString("en-US")} characters to record.`.slice(0, 2000);

export const GAMES_CAST_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "voice_search",
    title: "Search the Voice Library",
    description: "Voice Library voices, free, most used first: search words, gender, age, accent, language (en), useCase, descriptive; page from 0, limit<=50. Rows may be named by cast_propose for a day; leftOut counts voices that may not be cast.",
    input: z
      .object({
        search: z.string().trim().min(1).max(120).optional(),
        gender: z.enum(["male", "female", "neutral"]).optional(),
        age: z.enum(["young", "middle_aged", "old"]).optional(),
        accent: z.string().min(1).max(40).optional(),
        language: z.string().min(2).max(8).optional(),
        useCase: z.string().min(1).max(60).optional(),
        descriptive: z.string().min(1).max(60).optional(),
        page: z.number().int().min(0).max(100).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      })
      .strict(),
    // It calls a vendor and keeps the rows it read, so it is no read; it costs nothing.
    annotations: LAUNCHES,
    writes: true,
    run: async ({ useCase, descriptive, ...q }, ctx) => {
      const s = ctx.deps.store();
      if (!s.ok) return s;
      const { searchVoices } = await import("../../../../lib/producers/voiceSlates.ts");
      const r = await searchVoices(s.value, { ...q, ...(useCase === undefined ? {} : { use_cases: useCase }), ...(descriptive === undefined ? {} : { descriptives: descriptive }) }, ctx.agent.actor);
      return r.ok ? ok({ voices: r.value.voices.map(rowOf), leftOut: r.value.leftOut, ...(r.value.next === undefined ? {} : { next: r.value.next }) }) : r;
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "cast_propose",
    title: "Propose a casting slate",
    description: "A slate for roleId (or narrator): brief, 3-5 lines {register, text} from its script, one untagged; 4-10 candidates {voiceId | description, why, axis}. After a round, kept ones come along: omit lines. The owner confirms and picks.",
    input: z
      .object({
        slug: slugArg,
        roleId: roleArg,
        brief: z.string().trim().min(1).max(SLATE_MAX.brief),
        lines: z.array(z.unknown()).max(SLATE_MAX.lines).optional(),
        candidates: z.array(z.unknown()).min(1).max(SLATE_MAX.candidates),
        replying: z.string().regex(TURN_ID_RE).optional(),
      })
      .strict(),
    annotations: WRITES,
    writes: true,
    run: async ({ slug, roleId, replying, ...ask }, ctx) => {
      const k = ctx.deps.store();
      if (!k.ok) return k;
      const { appendGameTurn } = await import("../../../../lib/games/relay.ts");
      // The say is checked before anything is filed: a `replying` the game never heard refuses the slate.
      if (replying !== undefined) {
        const said = appendGameTurn(k.value, { slug, replyTo: replying, text: "cast_propose" }, ctx.agent.actor, true);
        if (!said.ok) return said;
      }
      const { gameSlate, proposeGameSlate } = await import("../../../../lib/games/cast.ts");
      const made = proposeGameSlate(k.value, { slug, roleId, ask, by: ctx.agent.name, actor: ctx.agent.actor });
      if (!made.ok) return made;
      const round = gameSlate(k.value, slug, roleId, made.value.id);
      if (!round.ok) return round;
      const { bill } = round.value;
      const answer = { slug, roleId, slateId: made.value.id, candidates: bill.candidates, characters: bill.characters, view: gameView(slug) };
      if (replying === undefined) return ok(answer);
      const t = appendGameTurn(k.value, { slug, replyTo: replying, text: proposedText(roleId, made.value, bill.characters) }, ctx.agent.actor);
      return ok({ ...answer, ...(t.ok ? { turnId: t.value.turnId } : { turnRefused: t.error.message }) });
    },
  }),
  defineOp({
    family: GAMES_OPS_FAMILY,
    op: "cast_read",
    title: "Read a casting",
    description: "A role's or the narrator's casting: the script its lines come from, the voice it holds, and a slate (slate, or the newest) with its state, each voice's verdict and the owner's words.",
    input: z.object({ slug: slugArg, roleId: roleArg, slate: z.string().regex(/^sl-\d{1,4}$/).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async ({ slug, roleId, slate }, ctx) => {
      const k = ctx.deps.store();
      if (!k.ok) return k;
      const g = await guard(() => readGame(slug));
      if (!g.ok) return g;
      const held = roleId === NARRATOR ? g.value.narrator : g.value.roles.find((r) => r.id === roleId);
      if (held === undefined && roleId !== NARRATOR) return err("not-found", `${slug} has no role ${roleId}`);
      const { gameSlate } = await import("../../../../lib/games/cast.ts");
      const round = gameSlate(k.value, slug, roleId, slate);
      if (!round.ok && (round.error.code !== "not-found" || slate !== undefined)) return round;
      const cast = held?.voiceId === undefined ? {} : { cast: { voiceId: held.voiceId, ...(held.voice === undefined ? {} : { voice: held.voice }), ...(held.voiceDry === true ? { dry: true } : {}) } };
      return ok({ slug, roleId, ...cast, ...scriptRead(g.value, roleId), ...(round.ok ? { round: roundRead(round.value) } : {}) });
    },
  }),
];
