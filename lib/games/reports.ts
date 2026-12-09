import { readdir } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import { ok, type Result } from "@gt/domain/errors";
import { FEELINGS, type Feeling } from "@gt/domain/gameHeart";

import { readJson, writeJsonAtomic } from "../foundry/runStore.ts";
import { gameDir } from "./store.ts";

// A DATING GAME'S TRIAL REPORTS (spark dating-sim WP-E), for the owner's Heart desk and the agent's `trials` read. A TRIAL is
// one headless run by a persona (pipeline/game-trial.mts), kept at `<GAMES_STORE_DIR>/<slug>/trials/<ts>-<persona>.json`
// and read here through its door; a file that does not pass it is skipped and counted, never guessed at. A live run's row
// is ./runSummary.ts (pure: the room draws it in the browser).
//
// The report is for the owner and the agent, never the player: it carries the hidden values raw beside the feeling word.

export const PERSONAS = ["kind", "clumsy", "pushy"] as const;
export type Persona = (typeof PERSONAS)[number];
export const TRIALS_MAX = 50;

export type TrialScene = {
  readonly screenId: string;
  readonly title: string;
  readonly live: boolean;
  /** The persona's lines and her answers on this scene, in order. */
  readonly talk?: readonly { readonly who: "player" | "role"; readonly text: string }[];
  readonly warmth: number;
  readonly feeling: Feeling;
  /** The hidden values on leaving, raw, by value id. */
  readonly values: Readonly<Record<string, number>>;
  readonly ms: number;
};

export type TrialReport = {
  readonly slug: string;
  readonly persona: Persona;
  readonly at: string;
  /** The game's `updatedAt` the trial played. */
  readonly rev: string;
  readonly dry?: true;
  readonly beats: readonly number[];
  readonly scenes: readonly TrialScene[];
  readonly verdict?: { readonly yes: boolean; readonly reason: string };
  readonly ending?: { readonly screenId: string; readonly name: string };
  readonly stopped: "ending" | "max-scenes" | "stuck";
  /** Why a run stuck, in the engine's words. */
  readonly stuck?: string;
  readonly pictures: { readonly hit: number; readonly drawn: number };
  readonly wallMs: number;
};

const words = (max: number) => z.string().max(max);
const trialSchema = z.strictObject({
  slug: z.string().min(1).max(64),
  persona: z.enum(PERSONAS),
  at: z.string().min(1).max(40),
  rev: z.string().min(1).max(40),
  dry: z.literal(true).optional(),
  beats: z.array(z.number().int().min(1).max(8)).max(64),
  scenes: z
    .array(
      z.strictObject({
        screenId: z.string().min(1).max(16),
        title: words(200),
        live: z.boolean(),
        talk: z.array(z.strictObject({ who: z.enum(["player", "role"]), text: words(600) })).max(32).optional(),
        warmth: z.number().min(0).max(1),
        feeling: z.enum(FEELINGS),
        values: z.record(z.string().max(24), z.number()),
        ms: z.number().int().min(0),
      }),
    )
    .max(200),
  verdict: z.strictObject({ yes: z.boolean(), reason: words(600) }).optional(),
  ending: z.strictObject({ screenId: z.string().min(1).max(16), name: words(200) }).optional(),
  stopped: z.enum(["ending", "max-scenes", "stuck"]),
  stuck: words(400).optional(),
  pictures: z.strictObject({ hit: z.number().int().min(0), drawn: z.number().int().min(0) }),
  wallMs: z.number().int().min(0),
});

export const parseTrial = (raw: unknown): Result<TrialReport> => parseAt("trial report", trialSchema, raw) as Result<TrialReport>;

export const trialsDir = (slug: string): string => path.join(gameDir(slug), "trials");

/** `2026-12-09T17:31:57.123Z` + `kind` -> `20261209T173157-kind.json`. */
export const trialFile = (at: string, persona: Persona): string => `${at.replace(/[-:]/g, "").replace(/\.\d+Z$/, "").replace(/Z$/, "")}-${persona}.json`;

/** The report written through its own door, atomically; the path it took. */
export async function writeTrial(report: TrialReport): Promise<Result<string>> {
  const r = parseTrial(report);
  if (!r.ok) return r;
  const file = path.join(trialsDir(report.slug), trialFile(report.at, report.persona));
  await writeJsonAtomic(file, r.value);
  return ok(file);
}

/** The game's trial reports, newest first, at most `max`; the files that did not pass the door, counted. */
export async function listTrials(slug: string, max: number = TRIALS_MAX): Promise<Result<{ readonly trials: readonly TrialReport[]; readonly unread: number }>> {
  let names: string[];
  try {
    names = (await readdir(trialsDir(slug))).filter((n) => n.endsWith(".json"));
  } catch {
    return ok({ trials: [], unread: 0 });
  }
  const trials: TrialReport[] = [];
  let unread = 0;
  for (const n of names.sort().reverse().slice(0, max)) {
    const raw = await readJson<unknown>(path.join(trialsDir(slug), n)).catch(() => /* drop: an unreadable report is counted as unread below */ null);
    const t = raw === null ? undefined : parseTrial(raw);
    if (t?.ok === true) trials.push(t.value);
    else unread += 1;
  }
  return ok({ trials: trials.sort((a, b) => b.at.localeCompare(a.at)), unread });
}
