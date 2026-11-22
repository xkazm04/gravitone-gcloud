import { z } from "zod";

import { err, isAppError, ok, type AppErrorCode, type Result } from "@gt/domain/errors";
import type { Game, Line, Location, Role, Screen } from "@gt/domain/game";
import { GAME_SLUG_RE } from "@gt/domain/game.schema";
import type { McpFamily } from "@gt/domain/mcp";

import { FoundryError } from "../../../../lib/foundry/runStore.ts";

// WHAT THE `games` OPS SHARE (./games.ts, ./gamesWrite.ts): the store's thrown FoundryError as a Result, the
// compact outline a read answers by default, and the rule that keeps the agent's writes off what was drawn,
// recorded or cast. The agent writes words and graph; pictures are drawn by the art job and picked by the owner,
// takes are recorded by the lines job, voices and sheets come from casting. So an agent's screen, role or location
// may not carry any of those, and a write carries the held ones over by id - it never clears them. Changing the
// words of a line that has takes, or dropping a screen, line, role or location that holds media, is refused by
// name: those are the owner's, in the screen modal.

export const GAMES_OPS_FAMILY: McpFamily = "games";
export const slugArg = z.string().regex(GAME_SLUG_RE);
export const screenIdArg = z.string().regex(/^s-[0-9]{1,5}$/);
/** Where the game is shown (the /games route, spark games S2). */
export const gameView = (slug: string): string => `/games/${slug}`;

const BY_STATUS: Readonly<Record<number, AppErrorCode>> = { 400: "invalid", 403: "refused", 404: "not-found", 409: "conflict", 422: "invalid", 501: "unavailable", 503: "unavailable" };

/** A store call as a Result: a FoundryError keeps its sentence, its status becomes the code. */
export async function guard<T>(f: () => Promise<T>): Promise<Result<T>> {
  try {
    return ok(await f());
  } catch (e) {
    if (e instanceof FoundryError) return err(BY_STATUS[e.status] ?? "internal", e.message, { cause: e });
    if (isAppError(e)) return { ok: false, error: e };
    throw e;
  }
}

/* ── the outline ─────────────────────────────────────────────────────────── */

export type OutlineRow = {
  readonly id: string;
  readonly title: string;
  readonly to: readonly string[];
  readonly ending?: Screen["ending"];
  readonly reads?: readonly string[];
  readonly writes?: readonly string[];
  readonly lines: number;
  readonly picture: "picked" | "drawn" | "none";
};

const uniq = (xs: readonly string[]): readonly string[] => [...new Set(xs)];

/** One screen in a few fields: where its choices lead, the flags they read and write, its lines and picture. */
export function outlineOf(s: Screen): OutlineRow {
  const reads = uniq(s.choices.flatMap((c) => (c.when === undefined ? [] : [c.when.flag])));
  const writes = uniq(s.choices.flatMap((c) => (c.sets ?? []).map((a) => a.flag)));
  return {
    id: s.id,
    title: s.title,
    to: s.choices.map((c) => c.to),
    ...(s.ending === undefined ? {} : { ending: s.ending }),
    ...(reads.length === 0 ? {} : { reads }),
    ...(writes.length === 0 ? {} : { writes }),
    lines: s.lines.length,
    picture: s.image?.picked !== undefined ? "picked" : (s.image?.variants.length ?? 0) > 0 ? "drawn" : "none",
  };
}

/* ── the agent's writes, kept off media ──────────────────────────────────── */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const refused = (message: string): Result<never> => err("refused", message);

const lineSame = (a: Line, b: Record<string, unknown>): boolean => a.text === b["text"] && a.roleId === b["roleId"] && a.direction === b["direction"];

/** The agent's screens with the held picture and takes carried over by id; the door (the store) reads them next. */
export function agentScreens(g: Game, raws: readonly unknown[]): Result<readonly unknown[]> {
  const held = new Map(g.screens.map((s) => [s.id, s]));
  const out: unknown[] = [];
  for (const raw of raws) {
    if (!isRecord(raw)) return err("invalid", "games write: a screen is an object {id, title, happens, locationId, roleIds, lines, choices, ending?}");
    const id = String(raw["id"]);
    if ("image" in raw) return refused(`${id}: a screen's picture is drawn by ask_art and picked by the owner; leave \`image\` out`);
    const was = held.get(id);
    const rawLines = Array.isArray(raw["lines"]) ? raw["lines"] : [];
    const lines: unknown[] = [];
    for (const l of rawLines) {
      if (!isRecord(l)) return err("invalid", `${id}: a line is an object {id, roleId, text, direction?}`);
      if ("active" in l || (Array.isArray(l["takes"]) && l["takes"].length > 0)) return refused(`${id} line ${String(l["id"])}: takes are recorded by ask_lines; leave \`takes\` and \`active\` out`);
      const before = was?.lines.find((x) => x.id === l["id"]);
      if (before !== undefined && before.takes.length > 0) {
        if (!lineSame(before, l)) return refused(`${id} line ${before.id} has ${before.takes.length} take(s); its words, speaker and direction are the owner's to change now`);
        lines.push({ ...l, takes: before.takes, ...(before.active === undefined ? {} : { active: before.active }) });
      } else lines.push({ ...l, takes: [] });
    }
    for (const l of was?.lines ?? []) {
      if (l.takes.length > 0 && !lines.some((x) => isRecord(x) && x["id"] === l.id)) return refused(`${id} line ${l.id} has ${l.takes.length} take(s) and may not be dropped; keep it in the screen's lines`);
    }
    out.push({ ...raw, lines, ...(was?.image === undefined ? {} : { image: was.image }) });
  }
  return ok(out);
}

const CAST_FIELDS = ["characterId", "voiceId", "sheetSha"] as const;

/** The agent's roles, the whole list: cast fields carried over by id, never set or dropped by the agent. */
export function agentRoles(g: Game, raws: readonly unknown[]): Result<readonly unknown[]> {
  const held = new Map<string, Role>(g.roles.map((r) => [r.id, r]));
  const out: unknown[] = [];
  for (const raw of raws) {
    if (!isRecord(raw)) return err("invalid", "games write: a role is an object {id, name, card}");
    const set = CAST_FIELDS.filter((f) => f in raw);
    if (set.length > 0) return refused(`role ${String(raw["id"])}: ${set.join(", ")} come from casting; leave them out`);
    const was = held.get(String(raw["id"]));
    out.push({ ...raw, ...(was === undefined ? {} : Object.fromEntries(CAST_FIELDS.filter((f) => was[f] !== undefined).map((f) => [f, was[f]]))) });
  }
  for (const r of g.roles) {
    const cast = CAST_FIELDS.some((f) => r[f] !== undefined);
    if (cast && !out.some((x) => isRecord(x) && x["id"] === r.id)) return refused(`role ${r.id} is cast and may not be dropped; keep it in roles`);
  }
  return ok(out);
}

/** The agent's locations, the whole list: a drawn plate carried over by id, never set or dropped by the agent. */
export function agentLocations(g: Game, raws: readonly unknown[]): Result<readonly unknown[]> {
  const held = new Map<string, Location>(g.locations.map((l) => [l.id, l]));
  const out: unknown[] = [];
  for (const raw of raws) {
    if (!isRecord(raw)) return err("invalid", "games write: a location is an object {id, name, card}");
    if ("plateSha" in raw) return refused(`location ${String(raw["id"])}: the plate is drawn by ask_art; leave plateSha out`);
    const was = held.get(String(raw["id"]));
    out.push({ ...raw, ...(was?.plateSha === undefined ? {} : { plateSha: was.plateSha }) });
  }
  for (const l of g.locations) {
    if (l.plateSha !== undefined && !out.some((x) => isRecord(x) && x["id"] === l.id)) return refused(`location ${l.id} has a drawn plate and may not be dropped; keep it in locations`);
  }
  return ok(out);
}

/** Screens replaced or added by id, in the game's order (new ones at the end). */
export function mergeScreens(held: readonly Screen[], incoming: readonly Screen[]): readonly Screen[] {
  const next = [...held];
  const at = new Map(next.map((s, i) => [s.id, i]));
  for (const s of incoming) {
    const i = at.get(s.id);
    if (i === undefined) {
      at.set(s.id, next.length);
      next.push(s);
    } else next[i] = s;
  }
  return next;
}
