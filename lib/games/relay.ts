import "server-only";

import { randomBytes } from "node:crypto";

import type { Actor } from "@gt/domain/event";
import { err, ok, type Result } from "@gt/domain/errors";
import { GAMES_SAY_EVENT, GAMES_SESSION_KIND, GAMES_TURN_EVENT, gamesSayKey, gamesTurnKey } from "@gt/domain/game";
import { GAME_SLUG_RE, parseGameSay, parseGameTurn, type GameSay, type GameTurn, type SayWalk } from "@gt/domain/game.schema";
import { queryEvents } from "@gt/kernel/events-query";
import { appendOnce } from "@gt/kernel/ingest";
import type { Store } from "@gt/kernel/store";

// THE GAMES' AGENT RELAY (spark games WP2), the song lab's relay (lib/yue2/labRelay.ts) on the games' own event
// types: the owner says (`games.say`), the outside agent (/game-agent over `gt_games`) answers (`games.turn`).
// Both name the subject `{kind: "game", id: <slug>}` - a game IS the conversation, so there is no session to mint.
// A turn points at what it changed (screens, a proposal, a receipt); the page reads the game itself, never the
// turn's copy.
//
// LANE `image`. The event lane is the Floor's media vocabulary (@gt/domain/lane MEDIA_LANES, closed at four:
// image, article, audio, video); a game is none of them whole, and its pictures are most of its work, so its
// conversation sits on `image` as the song lab's sits on `audio`.
//
// ANSWERED: a turn whose `replyTo` names a say answers that say and every earlier say of its game (the agent
// read them together in one inbox). A turn without `replyTo` is one the agent opened itself after background
// work; it answers nothing.

export const GAMES_LANE = "image";
export const GAMES_POLL_MS = 500;
export const GAMES_WAIT_MAX_S = 25;
/** The newest relay events one read folds (bounded enumeration); a page is the kernel's largest. */
const PAGE = 1000;
const READ_MAX = 5000;
const SAYS_MAX = 50;

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";
const tail = (): string => [...randomBytes(4)].map((b) => BASE36[b % 36] ?? "0").join("");

/** A turn id no other turn has: `u-<time36>-<4>` for the owner's, `a-...` for the agent's. */
export const gameTurnId = (who: "u" | "a", nowMs: number): string => `${who}-${nowMs.toString(36)}-${tail()}`;

/* ── reads ───────────────────────────────────────────────────────────────── */

export type GameEvent = { readonly seq: number; readonly type: string; readonly data: unknown };

const subjectOf = (slug: string | undefined) => ({ kind: GAMES_SESSION_KIND, ...(slug === undefined ? {} : { id: slug }) });

/** Every relay event of these types (newest READ_MAX), newest first. */
export function scanGame(store: Store, types: readonly string[], slug?: string): Result<readonly GameEvent[]> {
  const out: GameEvent[] = [];
  let before: number | undefined;
  for (;;) {
    const page = queryEvents(store, { type: [...types], subject: subjectOf(slug), by: "seq", order: "desc", limit: PAGE, ...(before === undefined ? {} : { before }) });
    if (!page.ok) return page;
    for (const e of page.value.events) out.push({ seq: e.seq, type: e.type, data: e.data });
    if (!page.value.capped || page.value.next === undefined || out.length >= READ_MAX) return ok(out);
    before = page.value.next;
  }
}

const sayOf = (e: GameEvent): GameSay | undefined => {
  const p = parseGameSay(e.data);
  return p.ok ? p.value : undefined;
};
const turnOf = (e: GameEvent): GameTurn | undefined => {
  const p = parseGameTurn(e.data);
  return p.ok ? p.value : undefined;
};

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);

/* ── the owner's say ─────────────────────────────────────────────────────── */

export type SayInput = {
  readonly slug: string;
  readonly text: string;
  readonly focus?: string;
  /** The walk the owner played to `focus` (tiger C1): the agent replays it before anything else. */
  readonly walk?: SayWalk;
  readonly turnId?: string;
};

/** The owner's words on one game, filed once under their turn id: a retry with the same id and words appends
 *  nothing; other words under a used id are a conflict. The id is minted when the caller sends none. */
export function appendGameSay(store: Store, input: SayInput, actor: Actor, now?: Date): Result<GameSay> {
  const at = now ?? new Date();
  if (!GAME_SLUG_RE.test(input.slug)) return err("invalid", `games say: \`${input.slug}\` is not a game slug`);
  let heldAt: string | undefined;
  if (input.turnId !== undefined) {
    const says = scanGame(store, [GAMES_SAY_EVENT], input.slug);
    if (!says.ok) return says;
    heldAt = says.value.map(sayOf).find((s) => s?.turnId === input.turnId)?.at;
  }
  const say = parseGameSay({
    slug: input.slug,
    turnId: input.turnId ?? gameTurnId("u", at.getTime()),
    text: input.text,
    ...(input.focus === undefined ? {} : { focus: input.focus }),
    ...(input.walk === undefined ? {} : { walk: input.walk }),
    at: heldAt ?? at.toISOString(),
  });
  if (!say.ok) return say;
  const appended = store.tx((t) =>
    appendOnce(t, { actor, type: GAMES_SAY_EVENT, lane: GAMES_LANE, key: gamesSayKey(say.value.turnId), subject: { kind: GAMES_SESSION_KIND, id: say.value.slug }, data: { ...say.value } }),
  );
  if (!appended.ok) return appended;
  if (!appended.value.same) return err("conflict", `games.say: turn ${say.value.turnId} is already in the ledger with other words; send it again under a new id`);
  return ok(say.value);
}

/* ── the agent's turn ────────────────────────────────────────────────────── */

/** The agent's turn, read through the door whole (a bad envelope refuses all of it); `check` appends nothing.
 *  `turnId` and `at` are filled when left out; a retry under a held id is filled from the held turn, so a
 *  retried answer appends nothing twice. */
export function appendGameTurn(store: Store, raw: unknown, actor: Actor, check?: boolean): Result<GameTurn> {
  if (!isRecord(raw)) return err("invalid", "games turn: a turn is an object {slug, text, replyTo?, screens?, proposalId?, receiptId?}");
  const slug = raw["slug"];
  if (typeof slug !== "string" || !GAME_SLUG_RE.test(slug)) return err("invalid", "games turn: `slug` names the game it answers on");
  const nowMs = Date.now();
  const turns = scanGame(store, [GAMES_TURN_EVENT], slug);
  if (!turns.ok) return turns;
  const given = typeof raw["turnId"] === "string" ? turns.value.map(turnOf).find((t) => t?.turnId === raw["turnId"]) : undefined;
  const turn = parseGameTurn({ ...raw, turnId: raw["turnId"] ?? gameTurnId("a", nowMs), at: raw["at"] ?? given?.at ?? new Date(nowMs).toISOString() });
  if (!turn.ok) return turn;
  const t = turn.value;
  if (t.replyTo !== undefined) {
    const says = scanGame(store, [GAMES_SAY_EVENT], slug);
    if (!says.ok) return says;
    if (!says.value.some((e) => sayOf(e)?.turnId === t.replyTo)) return err("not-found", `games: ${slug} has no say ${t.replyTo}; answer one gt_games inbox returned`);
  }
  if (check === true) return ok(t);
  const appended = store.tx((tx) =>
    appendOnce(tx, { actor, type: GAMES_TURN_EVENT, lane: GAMES_LANE, key: gamesTurnKey(t.turnId), subject: { kind: GAMES_SESSION_KIND, id: t.slug }, data: { ...t } }),
  );
  if (!appended.ok) return appended;
  if (!appended.value.same) return err("conflict", `games.turn: turn ${t.turnId} is already in the ledger with other content; a new answer needs a new turnId`);
  return ok(t);
}

/* ── the inbox ───────────────────────────────────────────────────────────── */

export type GameInbox = { readonly says: readonly GameSay[]; readonly next: string };

const BOTH = [GAMES_SAY_EVENT, GAMES_TURN_EVENT];

/** Says in the window no turn of their game answers (see ANSWERED above), oldest first. */
function unanswered(events: readonly GameEvent[]): GameEvent[] {
  const sayAt = new Map<string, number>();
  for (const e of events) {
    const s = e.type === GAMES_SAY_EVENT ? sayOf(e) : undefined;
    if (s !== undefined) sayAt.set(`${s.slug}\u0000${s.turnId}`, e.seq);
  }
  const answeredTo = new Map<string, number>();
  for (const e of events) {
    const t = e.type === GAMES_TURN_EVENT ? turnOf(e) : undefined;
    if (t?.replyTo === undefined) continue;
    const seq = sayAt.get(`${t.slug}\u0000${t.replyTo}`);
    if (seq !== undefined && seq < e.seq) answeredTo.set(t.slug, Math.max(answeredTo.get(t.slug) ?? 0, seq));
  }
  return events
    .filter((e) => {
      const s = e.type === GAMES_SAY_EVENT ? sayOf(e) : undefined;
      return s !== undefined && e.seq > (answeredTo.get(s.slug) ?? 0);
    })
    .sort((a, b) => a.seq - b.seq);
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Says no later turn answers, on one game or all (long-poll up to `waitS`, 25 at most, every 500 ms). */
export async function gameInbox(store: Store, opts: { readonly slug?: string; readonly after?: string; readonly waitS?: number }): Promise<Result<GameInbox>> {
  if (opts.after !== undefined && !/^\d{1,15}$/.test(opts.after)) return err("invalid", "games inbox: `after` is the `next` of an earlier answer");
  if (opts.slug !== undefined && !GAME_SLUG_RE.test(opts.slug)) return err("invalid", `games inbox: \`${opts.slug}\` is not a game slug`);
  const deadline = Date.now() + Math.min(Math.max(opts.waitS ?? 0, 0), GAMES_WAIT_MAX_S) * 1000;
  let after = opts.after === undefined ? undefined : Number(opts.after);
  let found: GameEvent[] = [];
  let head = 0;
  for (;;) {
    const types = after === undefined ? BOTH : [GAMES_SAY_EVENT];
    const page = queryEvents(store, { type: types, subject: subjectOf(opts.slug), by: "seq", order: after === undefined ? "desc" : "asc", limit: after === undefined ? PAGE : SAYS_MAX, ...(after === undefined ? {} : { after }) });
    if (!page.ok) return page;
    const events = page.value.events.map((e) => ({ seq: e.seq, type: e.type, data: e.data }));
    head = page.value.head;
    if (after === undefined) {
      found = unanswered(events).slice(0, SAYS_MAX);
      // Nothing waits: from here on, only what is newer than the ledger's head now.
      if (found.length === 0) after = head;
    } else found = events;
    const left = deadline - Date.now();
    if (found.length > 0 || left <= 0) break;
    await sleep(Math.min(GAMES_POLL_MS, left));
  }
  const says = found.map(sayOf).filter((s): s is GameSay => s !== undefined);
  // The `after` for the next call: past every say answered here, or the head when none came.
  return ok({ says, next: String(found.at(-1)?.seq ?? Math.max(after ?? 0, head)) });
}

/* ── the thread ──────────────────────────────────────────────────────────── */

export type GameThread = { readonly slug: string; readonly says: readonly GameSay[]; readonly turns: readonly GameTurn[] };

/** One game's says and turns, oldest first (the page's conversation read). */
export function gameThread(store: Store, slug: string): Result<GameThread> {
  const all = scanGame(store, BOTH, slug);
  if (!all.ok) return all;
  const says: GameSay[] = [];
  const turns: GameTurn[] = [];
  for (const e of [...all.value].reverse()) {
    if (e.type === GAMES_SAY_EVENT) {
      const s = sayOf(e);
      if (s !== undefined) says.push(s);
    } else {
      const t = turnOf(e);
      if (t !== undefined) turns.push(t);
    }
  }
  return ok({ slug, says, turns });
}
