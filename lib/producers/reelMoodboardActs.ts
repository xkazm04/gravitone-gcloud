// THE MOODBOARD JOB'S TWO STEPS (WP-C; the launch and the binding are ./reelMoodboard.ts).
//
//   draw   the request's prompts as image turns at once on the ChatGPT seat (live), or as stand-ins booked as
//          would-calls (dry); each PNG lands in the kernel's blob store by its sha256. An image that fails is named
//          in its own words and the rest stand: three concepts with one missing is still a moodboard.
//   post   one agent-side turn onto the request's thread: an image piece holding the shas (and what failed), filed
//          through the shared chat relay (lib/chat/relay.ts) once under an id the job fixes, so a resumed post appends
//          nothing twice.
import { readFile } from "node:fs/promises";

import { errorMessage } from "@gt/domain/errors";
import type { EventData } from "@gt/domain/event";
import { blobStore } from "@gt/kernel/blob";
import type { StepContext, StepOutcome } from "@gt/kernel/job-core";
import type { Store } from "@gt/kernel/store";
import { madePaid } from "@gt/producers/research/partAct";
import { meteredCall } from "@gt/producers/research/metered";

import type { AgentTurn, MoodImage } from "../../app/(studio)/reels/new/_agent/kinds.ts";
import { REEL_CHAT } from "../../app/(studio)/reels/new/_agent/kinds.ts";
import { appendTurn } from "../chat/relay.ts";
import { CODEX_MODEL, drawCodex, type CodexRequest } from "../imaging/local/codex.ts";
import { blobRootOf } from "../kernelProcess.ts";
import type { MoodboardRequest } from "./reelMoodboard.ts";
import { standIdea } from "./scoutIdeaActs.ts";

/** Every outside thing the job calls: the Codex image turn. A test hands a fake. */
export type MoodboardEngines = { readonly draw: (req: CodexRequest) => Promise<{ readonly png: Uint8Array; readonly model?: string }> };

export const LIVE_MOODBOARD_ENGINES: MoodboardEngines = { draw: (req) => drawCodex(req) };

const PNG = "image/png";
const ACTOR = { kind: "machine", id: "reel-moodboard" } as const;

type Drawn = { readonly n: number; readonly sha?: string; readonly failed?: string };

async function referenceOf(store: Store, sha: string | undefined): Promise<readonly Uint8Array[]> {
  if (sha === undefined) return [];
  const at = blobStore(blobRootOf(store)).pathOf({ sha256: sha, bytes: 0, mime: PNG });
  if (!at.ok) throw at.error;
  return [new Uint8Array(await readFile(at.value))];
}

export async function drawAct(e: MoodboardEngines, store: Store, req: MoodboardRequest, ctx: StepContext): Promise<StepOutcome> {
  const blobs = blobStore(blobRootOf(store));
  let refs: readonly Uint8Array[];
  try {
    refs = await referenceOf(store, req.ref);
  } catch (x) {
    return { kind: "fatal", code: "not-found", message: `the picked reference ${req.ref ?? ""} is not in the blob store: ${errorMessage(x)}` };
  }
  const live = ctx.job.mode.kind === "live";
  const one = async (prompt: string, n: number): Promise<Drawn> => {
    try {
      const ask: CodexRequest = { prompt, aspect: "16:9", ...(refs.length === 0 ? {} : { refs }) };
      const got = live
        ? await e.draw(ask)
        : await meteredCall<{ png: Uint8Array; model: string }>(ctx, {
            provider: "codex",
            model: CODEX_MODEL,
            payload: { prompt, aspect: "16:9", refs: refs.length },
            estimate: req.estimates.draw,
            stand: () => ({ png: new Uint8Array(standIdea(n)), model: "dry stand-in" }),
            live: async () => ({ value: { model: CODEX_MODEL, ...(await e.draw(ask)) }, unpriced: "the operator's ChatGPT seat: no per-image bill; its quota is the limit" }),
          });
      const put = await blobs.put(got.png, PNG);
      return put.ok ? { n, sha: put.value.sha256 } : { n, failed: put.error.message };
    } catch (x) {
      return { n, failed: errorMessage(x) };
    }
  };
  // Live: the three turns at once (the seat runs three). Dry: in order, through the step's one meter.
  const drawn: Drawn[] = [];
  if (live) drawn.push(...(await Promise.all(req.prompts.map((p, i) => one(p, i + 1)))));
  else for (const [i, p] of req.prompts.entries()) drawn.push(await one(p, i + 1));
  const out: EventData = { technique: req.technique, dry: !live, images: drawn.filter((d) => d.sha !== undefined).map((d) => ({ n: d.n, sha: d.sha ?? "" })), failed: drawn.filter((d) => d.failed !== undefined).map((d) => `image ${d.n}: ${d.failed ?? ""}`) };
  return madePaid(out, ctx);
}

/** The turn id a job's post files under: fixed by the job, so a retry appends nothing twice. */
export const moodboardTurnId = (jobId: string): string => `mb-${jobId.split(":").slice(2).join("-")}`.slice(0, 64);

function drawnOf(ctx: StepContext): { readonly images: readonly { readonly n: number; readonly sha: string }[]; readonly failed: readonly string[] } {
  const v = ctx.outputs.get("draw")?.value as { images?: unknown; failed?: unknown } | undefined;
  const images = Array.isArray(v?.images) ? (v.images as { n: number; sha: string }[]).filter((x) => typeof x.sha === "string" && /^[0-9a-f]{64}$/.test(x.sha)) : [];
  const failed = Array.isArray(v?.failed) ? (v.failed as unknown[]).filter((x): x is string => typeof x === "string") : [];
  return { images, failed };
}

export async function postAct(store: Store, req: MoodboardRequest, ctx: StepContext): Promise<StepOutcome> {
  const d = drawnOf(ctx);
  const images: MoodImage[] = d.images.map((x) => ({ sha: x.sha, mime: PNG, technique: req.technique, n: x.n }));
  const turn: AgentTurn = {
    id: moodboardTurnId(ctx.job.id),
    from: "agent",
    // The draw's booking time: a resumed post files the same turn, so it appends nothing twice.
    at: ctx.outputs.get("draw")?.at ?? new Date(0).toISOString(),
    pieces: [{ kind: "image", images, job: ctx.job.id, ...(d.failed.length === 0 ? {} : { failed: d.failed }) }],
  };
  const filed = appendTurn(store, REEL_CHAT, { thread: req.thread, turn }, ACTOR);
  if (!filed.ok) return { kind: "fatal", code: filed.error.code, message: filed.error.message };
  return { kind: "produced", output: { turn: turn.id, seq: filed.value.seq, images: images.length }, costUsd: 0 };
}
