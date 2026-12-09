import { z } from "zod";

import { err, isAppError, ok, type AppErrorCode, type Result } from "@gt/domain/errors";
import type { Game, Line, Location, Role, Screen } from "@gt/domain/game";
import { GAME_SLUG_RE } from "@gt/domain/game.schema";
import { leavesOf } from "@gt/domain/gameExpr";
import type { GameLook, ShellStyle } from "@gt/domain/gameLook";
import { actOf } from "@gt/domain/gameRoom";
import { shellGuide } from "@gt/domain/gameShell.guide";
import type { McpFamily } from "@gt/domain/mcp";

import { FoundryError } from "../../../../lib/foundry/runStore.ts";

import type { Obj } from "../op.ts";
import { carried, LINE_FIELDS, LOCATION_FIELDS, ROLE_FIELDS, SCREEN_FIELDS, studioHeld, studioSent } from "./gamesFields.ts";

// WHAT THE `games` OPS SHARE (./games.ts, ./gamesWrite.ts): the store's thrown FoundryError as a Result, the
// compact outline a read answers by default, and the rule that keeps the agent's writes off what was drawn,
// recorded or cast. The agent writes words and graph; pictures are drawn by the art job and picked by the owner,
// takes are recorded by the lines job, voices and sheets come from casting. So an agent's screen, role or location
// may not carry any of those, and a write carries the held ones over by id - it never clears them (./gamesFields.ts
// names whose each field is, staging included). Changing the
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
  readonly act: number;
  readonly locationId: string;
  readonly to: readonly string[];
  readonly ending?: Screen["ending"];
  readonly reads?: readonly string[];
  readonly writes?: readonly string[];
  readonly lines: number;
  readonly staging?: Screen["staging"];
  readonly picture: "picked" | "drawn" | "none";
  /** A choice rolls (`Choice.check`); the screen is a live moment (`Screen.live`). */
  readonly check?: true;
  readonly live?: true;
};

const uniq = (xs: readonly string[]): readonly string[] => [...new Set(xs)];

/** One screen in a few fields: where its ways out lead, the flags it reads and writes, its lines, staging and picture. */
export function outlineOf(s: Screen): OutlineRow {
  const ways = [...s.choices, ...(s.next ?? [])];
  // A check's fail is a way out too: where it leads, what it writes, and the stat it rolls with.
  const fails = s.choices.flatMap((c) => (c.check === undefined ? [] : [c.check]));
  const reads = uniq([...[...ways, ...s.lines].flatMap((x) => leavesOf(x.when).map((c) => c.flag)), ...fails.flatMap((k) => (k.stat === undefined ? [] : [k.stat]))]);
  const writes = uniq([...ways, s, ...fails.map((k) => k.fail)].flatMap((x) => (x.sets ?? []).map((a) => a.flag)));
  return {
    id: s.id,
    title: s.title,
    act: actOf(s.id),
    locationId: s.locationId,
    to: [...ways.map((c) => c.to), ...fails.map((k) => k.fail.to)],
    ...(s.ending === undefined ? {} : { ending: s.ending }),
    ...(reads.length === 0 ? {} : { reads }),
    ...(writes.length === 0 ? {} : { writes }),
    lines: s.lines.length,
    ...(s.staging === undefined ? {} : { staging: s.staging }),
    picture: s.image?.picked !== undefined ? "picked" : (s.image?.variants.length ?? 0) > 0 ? "drawn" : "none",
    ...(s.choices.some((c) => c.check !== undefined) ? { check: true as const } : {}),
    ...(s.live === undefined ? {} : { live: true as const }),
  };
}

/** Full screens as `read` answers them: what `write` takes back, and nothing it refuses. The prompts and takes a screen
 *  carries are most of its bytes and the agent may not send them, so a picture is an address and a take a line's id. */
export function screensRead(g: Game, ids: ReadonlySet<string>): Obj {
  const held = g.screens.filter((s) => ids.has(s.id));
  const missing = [...ids].filter((id) => !held.some((s) => s.id === id));
  const pictures = held.flatMap((s) => {
    const v = s.image?.variants.find((x) => x.id === s.image?.picked);
    return v === undefined ? [] : [[s.id, `/api/blob/${v.blobSha}?w=1280`] as const];
  });
  const recorded = held.flatMap((s) => s.lines.filter((l) => l.takes.length > 0).map((l) => `${s.id}/${l.id}`));
  return {
    slug: g.slug,
    screens: held.map(({ image: _i, ...s }) => ({ ...s, lines: s.lines.map(({ takes: _t, active: _a, ...l }) => l) })),
    pictures: Object.fromEntries(pictures),
    recorded,
    ...(missing.length === 0 ? {} : { missing }),
    updatedAt: g.updatedAt,
  };
}

/** The look as `read` answers it: whole, but a shell's stylesheet (up to 16 KB, nine held) is read by id (shellRead). */
export function lookRead(l: GameLook): Omit<GameLook, "shell"> & { readonly shell?: readonly Omit<ShellStyle, "css">[] } {
  const { shell, ...rest } = l;
  return { ...rest, ...(shell === undefined ? {} : { shell: shell.map(({ css: _css, ...s }) => s) }) };
}

/** `read` with `shell`, which answers that alone: "guide" is how a shell is written (generated from the player's tree and
 *  the stylesheet's door), an id is that held shell with its css. Neither belongs beside a game's outline. */
export function shellRead(g: Game, shell: string): Result<Obj> {
  if (shell === "guide") return ok({ slug: g.slug, guide: shellGuide() });
  const held = g.look?.shell?.find((s) => s.id === shell);
  return held === undefined ? err("not-found", `${g.slug} has no shell ${shell}`) : ok({ slug: g.slug, shell: held, picked: g.look?.pickedShell === shell });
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
        lines.push(carried(LINE_FIELDS, l, before));
      } else lines.push({ ...carried(LINE_FIELDS, l, before), takes: [] });
    }
    for (const l of was?.lines ?? []) {
      if (l.takes.length > 0 && !lines.some((x) => isRecord(x) && x["id"] === l.id)) return refused(`${id} line ${l.id} has ${l.takes.length} take(s) and may not be dropped; keep it in the screen's lines`);
    }
    out.push(carried(SCREEN_FIELDS, { ...raw, lines }, was));
  }
  return ok(out);
}

/** The agent's roles, the whole list: cast fields carried over by id, never set or dropped by the agent. */
export function agentRoles(g: Game, raws: readonly unknown[]): Result<readonly unknown[]> {
  const held = new Map<string, Role>(g.roles.map((r) => [r.id, r]));
  const out: unknown[] = [];
  for (const raw of raws) {
    if (!isRecord(raw)) return err("invalid", "games write: a role is an object {id, name, card}");
    const set = studioSent(ROLE_FIELDS, raw);
    if (set.length > 0) return refused(`role ${String(raw["id"])}: ${set.join(", ")} come from casting; leave them out`);
    out.push(carried(ROLE_FIELDS, raw, held.get(String(raw["id"]))));
  }
  for (const r of g.roles) {
    if (studioHeld(ROLE_FIELDS, r).length > 0 && !out.some((x) => isRecord(x) && x["id"] === r.id)) return refused(`role ${r.id} is cast and may not be dropped; keep it in roles`);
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
    out.push(carried(LOCATION_FIELDS, raw, held.get(String(raw["id"]))));
  }
  for (const l of g.locations) {
    if (l.plateSha !== undefined && !out.some((x) => isRecord(x) && x["id"] === l.id)) return refused(`location ${l.id} has a drawn plate and may not be dropped; keep it in locations`);
  }
  return ok(out);
}

/** Saved walks replaced or added by id, not yet through the door. Never the whole list: the owner keeps walks from the
 *  player too, and one kept since the agent's read would be gone. */
export function mergeTests(g: Game, raws: readonly unknown[]): Result<readonly unknown[]> {
  const next = new Map<unknown, unknown>((g.tests ?? []).map((t) => [t.id, t]));
  for (const raw of raws) {
    const id = isRecord(raw) ? raw["id"] : raw;
    // tiger C1: a pin (a kept walk with the owner's note) is the owner's - the same pin sent back is no change, any other is refused.
    const pin = (g.tests ?? []).find((t) => t.id === id && t.note !== undefined);
    if (pin !== undefined && JSON.stringify(pin) !== JSON.stringify(raw))
      return err("refused", `games write: tests: ${pin.id} is the owner's pin ("${pin.note ?? ""}"); fix the story until it passes, never the pin - write other walks under new ids`);
    next.set(id, raw);
  }
  return ok([...next.values()]);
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
