import { spawn } from "node:child_process";

import type { Drift } from "@gt/domain/productionGraph";

import { parseDrift, type EyeRunner } from "../production/eye.ts";

// THE CONTINUITY EYE OVER A GAME SCREEN (spark games WP3) - the production's eye (lib/production/eye.ts: Fable 5.2 on the
// operator's Claude seat, the WP0 Drift, `parseDrift`) asked of a screen variant: who each foreground person is against
// their sheet, whether the place of the plate is kept, whether their clothes are the written ones. Advisory: a drift
// buys one redraw (lib/producers/gameArt.ts) and is recorded on the variant, never a refusal.
//
// The runner spawns `claude` with an ARGUMENT LIST and no shell (repo law: a prompt on a shell command line is split at
// its first space), the `--` before the prompt as WP4 measured (without it --allowedTools swallows the prompt).

export type { EyeRunner };

export const EYE_MODEL = "claude-fable-5-2";
const EYE_TIMEOUT_MS = 5 * 60_000;

export type EyeFiles = {
  readonly frame: string;
  readonly plate: string;
  /** The foreground roles' sheets, by name, in image order. */
  readonly sheets: readonly { readonly name: string; readonly file: string }[];
};

export function screenEyePrompt(f: EyeFiles, direction: string): string {
  const sheets = f.sheets.map((s, i) => `(${i + 3}) ${s.file} - the reference sheet of who ${s.name} should be`).join("; ");
  const who = f.sheets.length === 0 ? "always holds: no one on screen has a sheet" : `is each person the one of their sheet - face, hair, build (${f.sheets.map((s) => s.name).join(", ")})`;
  return [
    `Read these images with the Read tool: (1) ${f.frame} - a game screen; (2) ${f.plate} - the place the screen should keep${sheets === "" ? "" : `; ${sheets}`}.`,
    `The screen was drawn from this direction: "${direction}"`,
    `Judge three axes, each "holds" or "drifts": identity (${who}), room (are the architecture, light and palette of image 2 kept; the camera may move), wardrobe (are the clothes the ones the direction names, not the sheets').`,
    `Reply with ONLY one JSON object, no prose, no code fence: {"identity":"holds|drifts","room":"holds|drifts","wardrobe":"holds|drifts","reason":"<at most 140 characters>"}`,
  ].join("\n");
}

/** How many axes drift: the measure "the better one" is kept by. */
export const driftCount = (d: Drift | null): number => (d === null ? 0 : [d.identity, d.room, d.wardrobe].filter((x) => x === "drifts").length);

async function askEye(run: EyeRunner, prompt: string): Promise<{ readonly drift: Drift | null; readonly why?: string }> {
  const got = await run(prompt).catch((e: unknown) => ({ ok: false as const, sentence: e instanceof Error ? e.message : String(e) }));
  if (!got.ok) return { drift: null, why: got.sentence.slice(0, 140) };
  const d = parseDrift(got.reply);
  return d === null ? { drift: null, why: got.reply.trim().slice(0, 140) } : { drift: d };
}

/** One eye read: the Drift, or null when the eye could not answer (no redraw is bought on an unread). */
export const readScreen = (run: EyeRunner, f: EyeFiles, direction: string): Promise<{ readonly drift: Drift | null; readonly why?: string }> => askEye(run, screenEyePrompt(f, direction));

/** The eye over a portrait (spark game-engine WP-D): identity against the sheet, and nothing else. A portrait has no place
 *  to keep and its expression is meant to differ, so the reply's other two axes are fixed in the ask and never read. */
export function portraitEyePrompt(f: { readonly portrait: string; readonly sheet: string }, name: string, card: string): string {
  return [
    `Read these images with the Read tool: (1) ${f.portrait} - a portrait; (2) ${f.sheet} - the reference sheet of who ${name} should be.`,
    `${name} is: "${card}"`,
    `Judge identity, "holds" or "drifts": is image 1 plainly the one of image 2 - face, hair, build, colouring, distinguishing marks. The expression, the head's angle, the ground and the drawing medium may differ; they are not drift.`,
    `Reply with ONLY one JSON object, no prose, no code fence: {"identity":"holds|drifts","room":"holds","wardrobe":"holds","reason":"<at most 140 characters>"}`,
  ].join("\n");
}

export type IdentityRead = { readonly identity: Drift["identity"] | "unread"; readonly why: string };

/** One identity read; `unread` when the eye could not answer (no redraw is bought on an unread). */
export async function readPortrait(run: EyeRunner, f: { readonly portrait: string; readonly sheet: string }, name: string, card: string): Promise<IdentityRead> {
  const got = await askEye(run, portraitEyePrompt(f, name, card));
  return got.drift === null ? { identity: "unread", why: got.why ?? "" } : { identity: got.drift.identity, why: got.drift.reason };
}

/** Fable on the operator's Claude seat, reading files under `cwd` (the blob root). No shell. */
export function fableRunner(cwd: string): EyeRunner {
  return (prompt) =>
    new Promise((resolve) => {
      const out: Buffer[] = [];
      const errs: Buffer[] = [];
      const p = spawn("claude", ["-p", "--model", EYE_MODEL, "--allowedTools", "Read", "--", prompt], { cwd, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      const timer = setTimeout(() => p.kill(), EYE_TIMEOUT_MS);
      p.stdout.on("data", (b: Buffer) => out.push(b));
      p.stderr.on("data", (b: Buffer) => errs.push(b));
      p.on("error", (e) => {
        clearTimeout(timer);
        resolve({ ok: false, sentence: e.message });
      });
      p.on("close", (code) => {
        clearTimeout(timer);
        const reply = Buffer.concat(out).toString("utf8");
        resolve(code === 0 ? { ok: true, reply } : { ok: false, sentence: (Buffer.concat(errs).toString("utf8").trim() || reply.trim() || `claude exited ${String(code)}`).slice(0, 140) });
      });
    });
}
