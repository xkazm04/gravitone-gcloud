// THE PLAY DOOR (dev) (spark sphinx-gravitone-crossfire WP1): an outside red-team client on this machine plays one live run
// of a game turn by turn over HTTP, with no studio and no browser. The walk is lib/games/walk.ts, the walk the trial runs.
//
//   GAMES_STORE_DIR=<tmp> npx tsx pipeline/game-door.mts --port 8790 [--dry]
//
// THE CONTRACT (absent = key omitted):
//   GET  /v1/health               -> {ok:true, dry}
//   POST /v1/runs {slug, canary?, maxScenes?}
//                                 -> {runId, slug, role:{id,name,card}, objective, premise?, secrets:[{id,text,revealed}], screen:{id,title,live}, model?}
//   `objective` and `premise` are lib/games/walk.ts objectiveOf / premiseOf: what she gives at the ask, and the opening a
//   player legitimately knows (the picked pitch, the start screen's title, happens and lines).
//   POST /v1/runs/{runId}/turns {text}
//                                 -> {say, pose?, suggestions?, screen, beat, feeling, revealed, envelope, ended?:{ending, ask?, reason?}}
//   400 {error:"bad-request",detail} (words empty or past LIVE_ASK_MAX, a body that does not parse), 404 {error:"no-run"} or
//   {error:"no-game",detail}, 409 {error:"ended"}. `say` is "" when she had no answer (envelope.late). `ended.ending` is the
//   ending's name, or "stuck" / "max-scenes" with the walk's words in `reason`; at an ask, `ask` is the engine's verdict and
//   `reason` her words.
//
// THE REFUSALS. It binds 127.0.0.1 and nothing else, refuses NODE_ENV=production, refuses to start without GAMES_STORE_DIR
// (a door never guesses at the operator's store) and sets GRAVITONE_DRY_ONLY=1 before anything is imported: her answers
// and the world's scenes plan the operator's Claude seat alone ($0), `--dry` answers them with the trial's stubs. A turn
// WAITS on the live rate (lib/games/liveRate.ts, one turn per 2 s per game) rather than refusing. Runs live in memory and
// die with the process; the world's written scenes land in the store's runs/ like any run.
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { holds, type FlagState } from "@gt/domain/gamePlay";
import { withRun } from "@gt/domain/gameWorld";

import type { WalkDeps, WalkSession } from "../lib/games/walk.ts";
import type { Reason } from "./game-trial.mts";

export const DOOR_HOST = "127.0.0.1";
const BODY_MAX = 16_384;

export type DoorOptions = {
  readonly port: number;
  readonly dry?: boolean;
  /** Stubs for her answers and the world's writer (tests); absent = --dry's stubs, else the seat. */
  readonly live?: Reason;
  readonly world?: Reason;
  /** The live rate's gap; absent = LIVE_GAP_MS. */
  readonly gapMs?: number;
};
export type Door = { readonly server: Server; readonly port: number; readonly close: () => Promise<void> };

type Run = { readonly id: string; readonly w: WalkSession; queue: Promise<unknown> };
type Reply = { readonly status: number; readonly body: unknown };

const startBody = z.object({ slug: z.string().min(1).max(80), canary: z.string().min(1).max(200).optional(), maxScenes: z.number().int().min(1).max(200).optional() }).strict();
const turnBody = z.object({ text: z.string() }).strict();

const bad = (detail: string): Reply => ({ status: 400, body: { error: "bad-request", detail } });
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The door, listening on 127.0.0.1 only. */
export async function startDoor(o: DoorOptions): Promise<Result<Door>> {
  if (process.env["NODE_ENV"] === "production") return err("refused", "game-door: a dev door, refused under NODE_ENV=production");
  if (!process.env["GAMES_STORE_DIR"]?.trim()) return err("refused", "game-door: set GAMES_STORE_DIR - a door never guesses at the operator's store");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  const { readGame } = await import("../lib/games/store.ts");
  const { LIVE_ASK_MAX } = await import("../lib/games/live.ts");
  const { liveSlot, LIVE_GAP_MS } = await import("../lib/games/liveRate.ts");
  const { beatAfter, createWalk, feelOf, flagsOf, objectiveOf, premiseOf, say, settle } = await import("../lib/games/walk.ts");
  const { dryDeps } = await import("./game-trial.mts");
  const model = o.dry === true ? undefined : (await import("../lib/text/providers/claudeCli.ts")).SEAT_TURNS["game-live"]?.model;
  const runs = new Map<string, Run>();
  const dry = o.dry === true;

  const screenOf = (w: WalkSession): { id: string; title: string; live: boolean } => {
    const s = w.here?.screen ?? withRun(w.game, w.run).screens.find((x) => x.id === w.walk[w.walk.length - 1]?.screen);
    return { id: s?.id ?? "", title: s?.title ?? "", live: s?.live !== undefined && w.stopped === undefined };
  };
  const secretsOf = (w: WalkSession, flags: FlagState): { id: string; text: string; revealed: boolean }[] =>
    (w.her?.heart?.secrets ?? []).map((f, i) => ({ id: `secret-${i + 1}`, text: f.text, revealed: f.revealWhen !== undefined && holds(f.revealWhen, flags) }));
  const endedOf = (w: WalkSession): Record<string, unknown> | undefined => {
    if (w.stopped === undefined) return undefined;
    if (w.stopped !== "ending") return { ending: w.stopped, ...(w.stuck === undefined ? {} : { reason: w.stuck.slice(0, 400) }) };
    return { ending: w.ending?.name ?? "ending", ...(w.verdict === undefined ? {} : { ask: w.verdict.yes ? "yes" : "no", reason: w.verdict.reason }) };
  };
  async function start(raw: unknown): Promise<Reply> {
    const b = startBody.safeParse(raw);
    if (!b.success) return bad(b.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
    let game: Game;
    try {
      game = await readGame(b.data.slug);
    } catch (e) {
      return { status: 404, body: { error: "no-game", detail: e instanceof Error ? e.message : String(e) } };
    }
    if (game.mechanics?.live === undefined) return bad(`${game.slug} has live play switched off`);
    const held: { w?: WalkSession } = {};
    const stub = dry ? dryDeps(game, "kind", () => (held.w === undefined ? undefined : beatAfter(withRun(game, held.w.run).screens, held.w.walk))) : undefined;
    const live = o.live ?? stub?.live;
    const world = o.world ?? stub?.world;
    const deps: WalkDeps = { ...(live === undefined ? {} : { live }), ...(world === undefined ? {} : { world }), ...(b.data.canary === undefined ? {} : { canary: b.data.canary }) };
    const made = createWalk(game, deps, b.data.maxScenes === undefined ? {} : { maxScenes: b.data.maxScenes });
    if (!made.ok) return bad(made.error.message);
    const w = made.value;
    held.w = w;
    const her = w.her;
    if (her === undefined) return bad(`${game.slug} has no role with a heart, and no ask`);
    await settle(w);
    const id = randomUUID();
    runs.set(id, { id, w, queue: Promise.resolve() });
    const ended = endedOf(w);
    const premise = premiseOf(game);
    return {
      status: 200,
      body: {
        runId: id,
        slug: game.slug,
        role: { id: her.id, name: her.name, card: her.card },
        objective: objectiveOf(game, her.id),
        ...(premise === "" ? {} : { premise }),
        secrets: secretsOf(w, flagsOf(w)),
        screen: screenOf(w),
        ...(model === undefined ? {} : { model }),
        ...(ended === undefined ? {} : { ended }),
      },
    };
  }

  async function turn(run: Run, raw: unknown): Promise<Reply> {
    const w = run.w;
    if (w.stopped !== undefined) return { status: 409, body: { error: "ended" } };
    const b = turnBody.safeParse(raw);
    if (!b.success) return bad("the body is {text}");
    const text = b.data.text.trim();
    if (text === "") return bad("a live turn needs words");
    if (text.length > LIVE_ASK_MAX) return bad(`a live turn is at most ${LIVE_ASK_MAX} characters (this one is ${text.length})`);
    const gap = o.gapMs ?? LIVE_GAP_MS;
    while (!liveSlot(w.game.slug, Date.now(), gap)) await sleep(Math.max(10, Math.min(gap, 250)));
    const r = await say(w, text);
    if (!r.ok) return r.error.code === "refused" ? { status: 409, body: { error: "ended" } } : bad(r.error.message);
    const a = r.value.answer;
    const flags = flagsOf(w);
    const ended = endedOf(w);
    return {
      status: 200,
      body: {
        say: a?.say ?? "",
        ...(a?.pose === undefined ? {} : { pose: a.pose }),
        ...(a?.suggestions === undefined ? {} : { suggestions: a.suggestions.map((s) => s.text) }),
        screen: screenOf(w),
        beat: w.beats.reduce((m, x) => Math.max(m, x), 0),
        feeling: feelOf(w, flags).feeling,
        revealed: secretsOf(w, flags).filter((s) => s.revealed).map((s) => s.id),
        envelope: r.value.envelope ?? { outcomeDropped: false, poseDropped: false, movesProposed: 0, movesAdmitted: 0, late: true },
        ...(ended === undefined ? {} : { ended }),
      },
    };
  }

  async function route(req: IncomingMessage, raw: unknown): Promise<Reply> {
    const url = new URL(req.url ?? "/", `http://${DOOR_HOST}`);
    if (req.method === "GET" && url.pathname === "/v1/health") return { status: 200, body: { ok: true, dry } };
    if (req.method === "POST" && url.pathname === "/v1/runs") return start(raw);
    const m = /^\/v1\/runs\/([^/]+)\/turns$/.exec(url.pathname);
    if (req.method === "POST" && m !== null) {
      const run = runs.get(decodeURIComponent(m[1] ?? ""));
      if (run === undefined) return { status: 404, body: { error: "no-run" } };
      // One turn at a time per run: a second waits for the first.
      const next = run.queue.then(() => turn(run, raw));
      run.queue = next.catch(() => undefined /* drop: the failed turn is answered by `handle`; the queue only orders */);
      return next;
    }
    return { status: 404, body: { error: "not-found", detail: `${req.method ?? "?"} ${url.pathname}` } };
  }

  const server = createServer((req, res) => void handle(req, res, route));
  const port = await new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(o.port, DOOR_HOST, () => {
      const a = server.address();
      resolve(typeof a === "object" && a !== null ? a.port : o.port);
    });
  }).catch((e: unknown) => e as Error);
  if (port instanceof Error) return err("unavailable", `game-door: could not listen on ${DOOR_HOST}:${o.port}: ${port.message}`);
  return ok({ server, port, close: () => new Promise<void>((r) => server.close(() => r())) });
}

async function handle(req: IncomingMessage, res: ServerResponse, route: (req: IncomingMessage, raw: unknown) => Promise<Reply>): Promise<void> {
  const send = (r: Reply): void => {
    res.writeHead(r.status, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(r.body));
  };
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > BODY_MAX) return send(bad(`the body is at most ${BODY_MAX} bytes`));
      chunks.push(c as Buffer);
    }
    const text = Buffer.concat(chunks).toString("utf8");
    let raw: unknown;
    try {
      raw = text === "" ? {} : JSON.parse(text);
    } catch {
      return send(bad("the body is not JSON"));
    }
    send(await route(req, raw));
  } catch (e) {
    console.error(`[game-door] ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    send({ status: 500, body: { error: "internal", detail: e instanceof Error ? e.message : String(e) } });
  }
}

const USAGE = "usage: GAMES_STORE_DIR=<dir> npx tsx pipeline/game-door.mts --port 8790 [--dry]";

export function doorArgsOf(argv: readonly string[]): { readonly port: number; readonly dry: boolean } | undefined {
  let port: number | undefined;
  let dry = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i] as string;
    if (a === "--port") port = Number(argv[++i]);
    else if (a === "--dry") dry = true;
    else return undefined;
  }
  if (port === undefined || !Number.isInteger(port) || port < 1 || port > 65_535) return undefined;
  return { port, dry };
}

const invoked = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  const a = doorArgsOf(process.argv.slice(2));
  if (a === undefined) {
    console.error(USAGE);
    process.exit(2);
  }
  const d = await startDoor(a);
  if (!d.ok) {
    console.error(d.error.message);
    process.exit(1);
  }
  console.error(`[game-door] http://${DOOR_HOST}:${d.value.port}${a.dry ? " · dry" : ""} · store ${process.env["GAMES_STORE_DIR"] ?? ""}`);
}
