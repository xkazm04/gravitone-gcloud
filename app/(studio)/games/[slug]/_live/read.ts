import "server-only";

// WHAT THE ROOM READS BESIDE THE GAME (spark games S2 WP6a): the relay's latest turn and say, whether the agent is at the
// game, the art, lines and casting jobs this game launched with their state, each speaker's newest casting round in
// figures, and each role's newest five-preview round with its candidates. Read per render from the kernel store (never written here); the room re-reads on every ledger event
// of its families (the live feed) and on a slow backstop, so a job that ends lands its take or picture with no reload.
//
// PRESENCE is the audio studio's rule (../../../audio/studio/_live/presence.ts): the /game-agent skill calls the MCP
// door with an act-scope token named `game-agent`, every call stamps its lastUsedAt, and a stamp inside the window is
// an agent listening. A token that exists but went quiet is `idle` (a say waits in the inbox for its next look); no
// such token at all is `none`.
//
// The fixture side reads nothing from the store: its universe is the committed know-how game, which no job touches.
import { parseAt } from "@gt/domain/door";
import { GAMES_SAY_EVENT, GAMES_TURN_EVENT, GAMES_SESSION_KIND, type Game } from "@gt/domain/game";
import type { GameSay, SayWalk } from "@gt/domain/game.schema";
import { jobSchema, type Job, type JobState } from "@gt/domain/job";
import { dryOnlyFrom } from "@gt/kernel/dryrun";
import { queryEvents } from "@gt/kernel/events-query";
import type { Reader, Store } from "@gt/kernel/store";
import { listTokens, type TokenRecord } from "@gt/kernel/token";
import { ART_REQUEST } from "@gt/producers/game-art/define";
import { LINES_REQUEST } from "@gt/producers/game-lines/define";

import { castLines } from "@/lib/games/castRead";
import { gameThread } from "@/lib/games/relay";
import { takeIsStale } from "@/lib/games/takes";
import { kernel } from "@/lib/kernelStore";
import { voiceRoundOf } from "@/lib/producers/productionVoices";

import { fixtureCastLines } from "../../_port/fixtureCasting.ts";
import { PRESENCE_WINDOW_MS } from "../../../audio/studio/_live/presence.ts";
import type { RoomJob, RoomLive, RoomPresence, RoomRound } from "./types.ts";

export const GAME_AGENT_TOKEN = "game-agent";
/** The newest jobs of a game the room shows (bounded enumeration): the open ones always fit under it. */
const JOBS_MAX = 40;

const FIXTURE_LIVE: Omit<RoomLive, "dryOnly" | "stale"> = { side: "fixture", head: 0, presence: "none", waiting: false, jobs: [], casting: {}, rounds: {} };

/** Every take whose line now reads differently from what it was billed for, as `screenId/lineId/takeId`. */
export function staleTakesOf(g: Game): readonly string[] {
  const out: string[] = [];
  for (const s of g.screens) for (const l of s.lines) for (const t of l.takes) if (takeIsStale(l, t)) out.push(`${s.id}/${l.id}/${t.id}`);
  return out;
}

/** Pure: the agent at this game, by its token's last use. */
export function presenceOf(tokens: readonly TokenRecord[], nowMs: number): RoomPresence {
  let held = false;
  for (const t of tokens) {
    if (t.name !== GAME_AGENT_TOKEN || t.scope !== "act" || t.revokedAt !== undefined || Date.parse(t.expiresAt) <= nowMs) continue;
    held = true;
    const used = t.lastUsedAt === undefined ? Number.NaN : Date.parse(t.lastUsedAt);
    if (Number.isFinite(used) && nowMs - used < PRESENCE_WINDOW_MS) return "listening";
  }
  return held ? "idle" : "none";
}

const records = (r: Reader, sql: string, ...args: (string | number)[]): Job[] => {
  const out: Job[] = [];
  for (const row of r.all(sql, ...args)) {
    const j = parseAt("job record", jobSchema, JSON.parse(String(row["record"])) as unknown);
    if (j.ok) out.push(j.value);
  }
  return out;
};

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The screens and lines a game job works on, off the request its launch wrote beside it. */
function jobOf(store: Store, j: Job): RoomJob {
  const art = j.producer === "game-art";
  const page = queryEvents(store, { type: [art ? ART_REQUEST : LINES_REQUEST], subject: { kind: "job", id: j.id }, limit: 1 });
  const d = page.ok ? page.value.events[0]?.data : undefined;
  const screens = new Set<string>();
  const lines: string[] = [];
  const items = isRecord(d) ? (art ? d["variants"] : d["lines"]) : undefined;
  if (Array.isArray(items)) {
    for (const x of items) {
      if (!isRecord(x) || typeof x["screenId"] !== "string") continue;
      screens.add(x["screenId"]);
      if (!art && typeof x["lineId"] === "string") lines.push(`${x["screenId"]}/${x["lineId"]}`);
    }
  }
  // A sample's screen is not among `screens`: a sample is not the screen's picture, and the screen's own ask stays free.
  const idOf = (key: string, field: string): string[] => {
    const x = isRecord(d) && art ? d[key] : undefined;
    return isRecord(x) && typeof x[field] === "string" ? [x[field]] : [];
  };
  return { jobId: j.id, producer: art ? "game-art" : "game-lines", state: j.state, dry: j.mode.kind === "dry", screens: [...screens], lines, samples: idOf("sample", "artId"), ornaments: idOf("ornaments", "hudId"), ...(j.error === undefined ? {} : { error: j.error.message }) };
}

const roundPrefix = (slug: string): string => `job:production-voices:game-${slug}:`;

/** The game's jobs of five-preview rounds, newest first (a slate's, `sl-<n>`, is read by lib/games/castRead.ts; job id `job:production-voices:game-<slug>:<role>:<round>[:create-<voice>]`). */
const roundJobs = (r: Reader, slug: string): Job[] => records(r, "SELECT record FROM jobs WHERE substr(id, 1, ?) = ? AND id NOT GLOB '*:sl-[0-9]*' ORDER BY n DESC LIMIT ?", roundPrefix(slug).length, roundPrefix(slug), JOBS_MAX);

/** Each role's newest audition round and its newest pick. Outside any read: voiceRoundOf opens its own. */
function roundsOf(store: Store, slug: string, all: readonly Job[]): Record<string, RoomRound> {
  const prefix = roundPrefix(slug);
  const out: Record<string, RoomRound> = {};
  for (const j of all) {
    if (j.id.includes(":create-")) continue;
    const [roleId] = j.id.slice(prefix.length).split(":");
    if (roleId === undefined || out[roleId] !== undefined) continue;
    const round = voiceRoundOf(store, j.id);
    const pick = all.find((x) => x.id.startsWith(`${j.id}:create-`));
    out[roleId] = {
      jobId: j.id,
      state: j.state,
      dry: j.mode.kind === "dry",
      candidates: round.ok ? round.value.voices.flatMap((v) => (v.preview === undefined ? [] : [{ id: v.id, label: v.label, url: v.preview.url }])) : [],
      ...(j.error === undefined ? {} : { error: j.error.message }),
      ...(round.ok ? {} : { error: round.error.message }),
      ...(pick === undefined ? {} : { pick: { jobId: pick.id, candidateId: pick.id.slice(pick.id.lastIndexOf(":create-") + 8), state: pick.state, ...(pick.error === undefined ? {} : { error: pick.error.message }) } }),
    };
  }
  return out;
}

/** tiger C1: where the say a turn answers was said from play, when it was. */
function thereOf(says: readonly GameSay[], replyTo: string | undefined): { readonly there?: { readonly focus: string; readonly walk: SayWalk } } {
  const said = replyTo === undefined ? undefined : says.find((s) => s.turnId === replyTo);
  return said?.focus === undefined || said.walk === undefined ? {} : { there: { focus: said.focus, walk: said.walk } };
}

/** The room's live read. A store that cannot be read answers its sentence in `note`, never a throw. */
export function roomLive(game: Game, side: "fixture" | "real", nowMs: number = Date.now()): RoomLive {
  const slug = game.slug;
  const dryOnly = dryOnlyFrom(process.env);
  const stale = staleTakesOf(game);
  if (side === "fixture") return { ...FIXTURE_LIVE, casting: fixtureCastLines(), dryOnly, stale };
  const k = kernel();
  if (!k.ok) return { ...FIXTURE_LIVE, side, dryOnly, stale, note: k.error.message };
  const store = k.value.store;
  const head = queryEvents(store, { type: [GAMES_SAY_EVENT, GAMES_TURN_EVENT], subject: { kind: GAMES_SESSION_KIND, id: slug }, limit: 1 });
  const thread = gameThread(store, slug);
  const read = store.read((r) => ({
    tokens: listTokens(r),
    jobs: records(r, "SELECT record FROM jobs WHERE substr(id, 1, ?) = ? OR substr(id, 1, ?) = ? ORDER BY n DESC LIMIT ?", `job:game-art:${slug}:`.length, `job:game-art:${slug}:`, `job:game-lines:${slug}:`.length, `job:game-lines:${slug}:`, JOBS_MAX),
    rounds: roundJobs(r, slug),
  }));
  if (!read.ok) return { ...FIXTURE_LIVE, side, dryOnly, stale, note: read.error.message };
  const casting = castLines(store, game);
  const t = thread.ok ? thread.value : { says: [], turns: [] };
  const turn = t.turns.at(-1);
  const say = t.says.at(-1);
  const answered = turn?.replyTo !== undefined && t.says.findIndex((s) => s.turnId === turn.replyTo) >= t.says.length - 1;
  // The newest say any turn answers (a turn answers its say and every earlier one): an ask reads answered up to it.
  const through = t.says[t.turns.reduce((m, x) => (x.replyTo === undefined ? m : Math.max(m, t.says.findIndex((s) => s.turnId === x.replyTo))), -1)];
  return {
    side,
    dryOnly,
    stale,
    head: head.ok ? head.value.head : 0,
    presence: presenceOf(read.value.tokens, nowMs),
    waiting: say !== undefined && !answered,
    jobs: read.value.jobs.map((j) => jobOf(store, j)),
    casting: casting.ok ? casting.value : {},
    rounds: roundsOf(store, slug, read.value.rounds),
    ...(turn === undefined ? {} : { turn: { text: turn.text, at: turn.at, ...(turn.screens === undefined ? {} : { screens: turn.screens }), ...(turn.receiptId === undefined ? {} : { receiptId: turn.receiptId }), ...thereOf(t.says, turn.replyTo) } }),
    ...(say === undefined ? {} : { say: { text: say.text, at: say.at, ...(say.focus === undefined ? {} : { focus: say.focus }) } }),
    ...(through === undefined ? {} : { answered: { turnId: through.turnId, at: through.at } }),
    ...(thread.ok ? (casting.ok ? {} : { note: casting.error.message }) : { note: thread.error.message }),
  };
}

export const isOpenJob = (s: JobState): boolean => s !== "done" && s !== "failed" && s !== "cancelled";
