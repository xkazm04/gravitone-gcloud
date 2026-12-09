import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Game, Role, Screen } from "@gt/domain/game";
import { FRAMINGS, SHOT_TIMES } from "@gt/domain/gameBank";
import { feelingOf, warmthOf } from "@gt/domain/gameHeart";
import { spoken, type FlagState, type Walk } from "@gt/domain/gamePlay";
import { POSES } from "@gt/domain/gameStaging";
import { landmarksOf, LIVE_SCREEN_RE, mustLand, nextLandmark, scenesSince, WORLD_MAX, withRun, type LandmarkAt, type LiveRun, type LiveScreen } from "@gt/domain/gameWorld";
import { parseLiveScreen } from "@gt/domain/gameWorld.schema";

import { reason as routerReason } from "../text/router.ts";
import { TextError } from "../text/errors.ts";
import { factsFor, promptText, sections, type ReasonFn } from "./live.ts";
import { newRunId, writeRun } from "./runs.ts";

// THE LIVE WORLD'S WRITER (spark dating-sim WP-B). The next live scene after a walk: the director's word first
// (@gt/domain/gameWorld mustLand -> the landmark), else one `game-world` turn on the seat (pipeline/GAME-WORLD-PROMPT.md)
// whose answer passes the live-screen door (parseLiveScreen), gets ONE repair, and otherwise falls to the next landmark.
// Her card and heart (values, dislikes, revealed secrets only) and the world ride every prompt (registry
// llm-dialogue-quality-control/voice-bible-in-every-prompt). Never writes a flag; heart moves ride live answers.
//
// WHAT THE MODEL WRITES is the scene's words and its choice of place, people, poses, ways and shot; WHAT THE CODE WRITES
// is every id (the screen's `l-<n>`, its lines', its choices'), the live talk's speaker default and empty facts, the
// shot's place and people (copied from the screen, so the bank matches what is drawn), and the turn bounds (2..4). A way
// may lead only to the next live scene's id or the next landmark's, both given to the model: a scene can never route
// past the director. A seat that cannot answer, a late answer, or two answers outside the door is no scene: the next
// landmark comes instead, so the story always goes on.

export const GAME_WORLD_TURN = "game-world" as const;
export const WORLD_TIMEOUT_MS = 20_000;
export const WORLD_PROMPT_FILE = path.join("pipeline", "GAME-WORLD-PROMPT.md");
/** The prompt file's line between the turn's prompt and the repair section appended to it on a second try. */
export const REPAIR_MARK = "===REPAIR===";
/** Steps of the walk the writer reads back. */
export const RECENT_STEPS = 6;
export const SCENE_LINES_MAX = 4;
export const SCENE_TURNS = { min: 2, max: 4 } as const;

export type WorldDeps = {
  readonly reason?: ReasonFn;
  readonly template?: string;
  readonly timeoutMs?: number;
  /** The clock a new run is stamped with; absent = now. */
  readonly now?: () => Date;
  /** A trial persona: a run this call creates is marked as the trial's, out of the owner's runs list. */
  readonly trial?: string;
};
export type NextScene = { readonly run: LiveRun; readonly next: LiveScreen | { readonly landmark: string } };

/** The schema the router is handed: the keys a scene needs, loose inside because the door below is the judge. */
export const WORLD_SCHEMA: Record<string, unknown> = {
  type: "object",
  required: ["title", "happens", "locationId", "roleIds", "lines", "live", "choices", "shot"],
  properties: {
    title: { type: "string" },
    happens: { type: "string" },
    locationId: { type: "string" },
    roleIds: { type: "array" },
    lines: { type: "array" },
    live: { type: "object" },
    choices: { type: "array" },
    shot: { type: "object" },
  },
};

/** What one scene is written against. */
export type WorldScene = { readonly game: Game; readonly run: LiveRun; readonly walk: Walk; readonly screens: readonly Screen[]; readonly mark: LandmarkAt; readonly id: string; readonly onId: string; readonly her?: Role };

const listed = (rows: readonly string[], none: string): string => (rows.length === 0 ? none : rows.map((r) => `- ${r}`).join("\n"));
const lNumber = (id: string): number => (LIVE_SCREEN_RE.test(id) ? Number(id.slice(2)) : 0);
const flagsOf = (walk: Walk): FlagState => walk[walk.length - 1]?.flags ?? {};

function beatsOf(w: WorldScene): string {
  const reached = new Set(w.walk.map((st) => st.screen));
  return landmarksOf(w.game.screens)
    .map((m) => {
      const s = w.screens.find((x) => x.id === m.screenId);
      const tag = m.screenId === w.mark.screenId ? " (NEXT)" : reached.has(m.screenId) ? " (played)" : "";
      return `- beat ${m.beat}, \`${m.screenId}\`${tag}: ${s?.title ?? ""}. ${s?.happens ?? ""}`;
    })
    .join("\n");
}

function recentOf(w: WorldScene): string {
  const name = (id: string): string => w.game.roles.find((r) => r.id === id)?.name ?? "Narrator";
  return w.walk
    .slice(-RECENT_STEPS)
    .map((st) => {
      const s = w.screens.find((x) => x.id === st.screen);
      const led = st.via !== undefined && "choice" in st.via ? `The player chose: ${st.via.label}\n` : "";
      const lines = s === undefined ? [] : spoken(s.lines, st.flags).map((l) => `  ${name(l.roleId)}: ${JSON.stringify(l.text)}`);
      return `${led}### ${s?.title ?? st.screen}\n${s?.happens ?? ""}${lines.length === 0 ? "" : `\n${lines.join("\n")}`}`;
    })
    .join("\n\n");
}

/** The whole prompt for one scene. Pure, so a test reads exactly what would be sent; sections first, then one slot pass. */
export function worldPrompt(template: string, w: WorldScene): string {
  const her = w.her;
  const flags = flagsOf(w.walk);
  const heart = her?.heart;
  const world = w.game.world;
  const remaining = Math.max(0, w.mark.withinScenes - scenesSince(w.screens, w.walk));
  const slots: Readonly<Record<string, string>> = {
    WORLD: world?.tone ?? "",
    LIMITS: listed(world?.limits ?? [], ""),
    BEATS: beatsOf(w),
    NEXT_BEAT: w.mark.screenId,
    REMAINING: String(remaining),
    HER_ID: her?.id ?? "",
    HER_NAME: her?.name ?? "",
    HER_CARD: her?.card ?? "",
    WANTS: heart?.wants ?? "",
    VALUES: listed(heart?.values ?? [], "- (nothing named)"),
    DISLIKES: listed(heart?.dislikes ?? [], "- (nothing named)"),
    SECRETS: listed(heart === undefined ? [] : factsFor(heart.secrets, flags), ""),
    FEELING: her === undefined ? "" : feelingOf(warmthOf(w.game.flags, her.id, flags)),
    RECENT: recentOf(w),
    LOCATIONS: listed(w.game.locations.map((l) => `\`${l.id}\` - ${l.name}`), "- (none)"),
    ROLES: listed(w.game.roles.map((r) => `\`${r.id}\` - ${r.name}`), "- (none)"),
    ID_ON: w.onId,
    POSES: POSES.join(", "),
    FRAMINGS: FRAMINGS.join(", "),
    TIMES: SHOT_TIMES.join(", "),
    LINES_MAX: String(SCENE_LINES_MAX),
  };
  const on = {
    WORLD: world !== undefined,
    LIMITS: (world?.limits.length ?? 0) > 0,
    HER: her !== undefined,
    HEART: heart !== undefined,
    SECRETS: heart !== undefined && factsFor(heart.secrets, flags).length > 0,
  };
  return sections(template, on).replace(/\{\{([A-Z_]+)\}\}/g, (all, key: string) => slots[key] ?? all);
}

const rec = (x: unknown): Record<string, unknown> => (typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const arr = (x: unknown): readonly unknown[] => (Array.isArray(x) ? x : []);
const isPose = (x: unknown): boolean => typeof x === "string" && (POSES as readonly string[]).includes(x);

/** A model's scene through the door: the code's ids and bounds put in, then parseLiveScreen, then the game's own facts
 *  (the place and the people exist, the ways reach only the next scene or the next beat). An error is the sentence a
 *  repair turn is shown. */
export function sceneOf(raw: unknown, w: WorldScene): Result<LiveScreen> {
  const j = rec(raw);
  const live = rec(j["live"]);
  const turns = typeof live["turnsMax"] === "number" ? Math.round(live["turnsMax"]) : SCENE_TURNS.min;
  const roleIds = arr(j["roleIds"]);
  const candidate = {
    id: w.id,
    title: j["title"],
    happens: j["happens"],
    locationId: j["locationId"],
    roleIds,
    lines: arr(j["lines"]).map((x, i) => {
      const l = rec(x);
      return { id: `line-${i + 1}`, roleId: l["roleId"], text: l["text"], takes: [], ...(isPose(l["pose"]) ? { pose: l["pose"] } : {}) };
    }),
    choices: arr(j["choices"]).map((x, i) => ({ id: `c-${i + 1}`, label: rec(x)["label"], to: rec(x)["to"] })),
    live: { roleId: live["roleId"] ?? w.her?.id, goal: live["goal"], turnsMax: Math.min(SCENE_TURNS.max, Math.max(SCENE_TURNS.min, turns)), facts: [] },
    shot: { ...rec(j["shot"]), locationId: j["locationId"], roleIds: [...roleIds].sort() },
  };
  const door = parseLiveScreen(candidate);
  if (!door.ok) return door;
  const s = door.value;
  const roles = new Set(w.game.roles.map((r) => r.id));
  const bad = (why: string): Result<LiveScreen> => err("invalid", `live screen: ${why}`);
  if (!w.game.locations.some((l) => l.id === s.locationId)) return bad(`locationId \`${s.locationId}\` is not a location of this game`);
  const stranger = [...s.roleIds, ...s.lines.map((l) => l.roleId), s.live?.roleId ?? ""].find((id) => !roles.has(id));
  if (stranger !== undefined) return bad(`\`${stranger}\` is not a role of this game`);
  if (s.lines.length > SCENE_LINES_MAX) return bad(`at most ${SCENE_LINES_MAX} lines (this scene has ${s.lines.length})`);
  if (s.choices.length < 2 || s.choices.length > 3) return bad(`two or three choices (this scene has ${s.choices.length})`);
  const way = s.choices.find((c) => c.to !== w.onId && c.to !== w.mark.screenId);
  if (way !== undefined) return bad(`a choice leads to \`${way.to}\`; a choice leads only to \`${w.onId}\` or \`${w.mark.screenId}\``);
  return ok(s);
}

type Asked = { readonly json: unknown } | { readonly failed: string; readonly shape: boolean } | "late";

async function askOnce(reason: ReasonFn, prompt: string, timeoutMs: number): Promise<Asked> {
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => {
      ctl.abort();
      resolve("late");
    }, timeoutMs);
  });
  const asked = reason({ turn: GAME_WORLD_TURN, prompt, schema: WORLD_SCHEMA, signal: ctl.signal }).then(
    (out): Asked => ({ json: out.json }),
    // `bad-response` is an answer outside its shape (prose, broken JSON, a missing key): the repair can mend it. Any
    // other failure is the seat's, and a second ask would only wait on it again.
    (e: unknown): Asked => ({ failed: e instanceof Error ? e.message : String(e), shape: e instanceof TextError && e.kind === "bad-response" }),
  );
  try {
    return await Promise.race([asked, late]);
  } finally {
    clearTimeout(timer);
  }
}

function told(why: string, game: Game, mark: LandmarkAt): void {
  console.log(`[game-world] ${game.slug}: no scene (${why}); the beat ${mark.screenId} comes next`);
}

export async function nextScene(game: Game, run: LiveRun | undefined, walk: Walk, d: WorldDeps = {}): Promise<Result<NextScene>> {
  if (game.mechanics?.world === undefined) return err("refused", `${game.slug} has the live world switched off`);
  if (walk.length === 0) return err("invalid", "a walk has at least one step");
  if (run !== undefined && run.slug !== game.slug) return err("invalid", `the run ${run.id} is of ${run.slug}, not ${game.slug}`);
  const at = (d.now?.() ?? new Date()).toISOString();
  const held: LiveRun = run ?? { id: newRunId(Date.parse(at)), slug: game.slug, rev: game.updatedAt, at, screens: [], pictures: {}, paints: 0, ...(d.trial === undefined ? {} : { trial: d.trial }) };
  const screens = withRun(game, held).screens;
  const mark = nextLandmark(screens, walk);
  if (mark === undefined) return err("refused", `${game.slug}: the walk is past its last beat, and no scene is written after it`);
  const save = (next: NextScene["next"], screensNow: readonly LiveScreen[] = held.screens): Result<NextScene> => {
    const written = writeRun({ ...held, screens: screensNow });
    return written.ok ? ok({ run: written.value, next }) : written;
  };
  const land = (): Result<NextScene> => save({ landmark: mark.screenId });
  if (mustLand(screens, walk)) return land();
  if (held.screens.length >= WORLD_MAX.runScreens) return (told("the run holds its most scenes", game, mark), land());

  const file = d.template === undefined ? await promptText(path.join(process.cwd(), WORLD_PROMPT_FILE)) : ok(d.template);
  if (!file.ok) return file;
  const [main = "", repair = ""] = file.value.split(REPAIR_MARK).map((p) => p.trim());
  const n = Math.max(0, ...held.screens.map((s) => lNumber(s.id))) + 1;
  const her = game.roles.find((r) => r.heart !== undefined);
  const w: WorldScene = { game, run: held, walk, screens, mark, id: `l-${n}`, onId: `l-${n + 1}`, ...(her === undefined ? {} : { her }) };
  const prompt = worldPrompt(main, w);
  const reason = d.reason ?? routerReason;
  const timeoutMs = d.timeoutMs ?? WORLD_TIMEOUT_MS;

  let last = "";
  let answer = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const fill: Readonly<Record<string, string>> = { ERROR: last, ANSWER: answer };
    const text = attempt === 0 ? prompt : `${prompt}\n\n${repair.replace(/\{\{(ERROR|ANSWER)\}\}/g, (_all, key: string) => fill[key] ?? "")}`;
    const got = await askOnce(reason, text, timeoutMs);
    if (got === "late") return (told(`later than ${timeoutMs} ms`, game, mark), land());
    if ("failed" in got) {
      if (!got.shape) return (told(got.failed.slice(0, 200), game, mark), land());
      last = got.failed.slice(0, 400);
      answer = "(not JSON)";
      continue;
    }
    const scene = sceneOf(got.json, w);
    if (scene.ok) return save(scene.value, [...held.screens, scene.value]);
    last = scene.error.message.slice(0, 400);
    answer = JSON.stringify(got.json ?? null).slice(0, 4000);
  }
  told(`two answers outside the door: ${last.slice(0, 200)}`, game, mark);
  return land();
}
