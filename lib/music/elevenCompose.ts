// ElevenLabs music: the doctrine compose, the free plan draft, and the detailed
// compose that section edits build on. SERVER ONLY, as the rest of lib/music.
// The wire facts are in lib/music/elevenlabs.ts's header; every call here goes
// through ./elevenMeter.ts `metered`.

import { errorMessage } from "@gt/domain/errors";
import { isAbort, keyOrThrow, TIMEOUT_MS, vendorFailure, vendorFetch } from "./elevenClient";
import { metered } from "./elevenMeter";
import { MusicError } from "./errors";
import type { DetailedMusicResult, MusicPlan, MusicResult, PlanSection, WirePlan } from "./types";

const ENDPOINT = "https://api.elevenlabs.io/v1/music";
const PLAN_ENDPOINT = "https://api.elevenlabs.io/v1/music/plan";
const DETAILED_ENDPOINT = "https://api.elevenlabs.io/v1/music/detailed";
const MODEL_ID = "music_v2";
/** Music's, in the body as before: ./outputFormat.ts says why the tier ladder is not wired to music. */
const OUTPUT_FORMAT = "mp3_44100_128";

/** One section → one wire chunk. The section name rides in square brackets,
 *  directions in braces, lyric lines verbatim — the vendor's text grammar. */
function toChunk(s: PlanSection) {
  const parts = [`[${s.name}]`];
  for (const d of s.directions ?? []) parts.push(`{${d}}`);
  for (const line of s.lyrics ?? []) parts.push(line);
  return {
    text: parts.join("\n"),
    duration_ms: s.durationMs,
    positive_styles: s.positiveStyles,
    negative_styles: s.negativeStyles,
    context_adherence: s.adherence ?? "high",
  };
}

/** A doctrine plan (cueToPlan's output) in the vendor's wire grammar — the same
 *  chunks composeMusic sends, for the detailed, stored-for-inpainting path that
 *  lib/sound renders Score cues on (op "cue"), so a cue's sections can later be
 *  edited one at a time. */
export function toWirePlan(plan: MusicPlan): WirePlan {
  return { chunks: plan.sections.map(toChunk) };
}

export async function composeMusic(
  plan: MusicPlan,
  /** The deadline, injectable exactly as runClaude's is: a probe cannot wait
   *  four minutes to prove the body read is covered by it. */
  timeoutMs: number = TIMEOUT_MS,
): Promise<MusicResult> {
  // PRE-FLIGHT FIRST, OUTSIDE THE METER. A plan this adapter refuses to send is
  // not a vendor call: it must not consume the ceiling and it must not write a
  // call line. The meter measures what we ASK THE VENDOR FOR, and this asks
  // nothing.
  const totalMs = plan.sections.reduce((n, s) => n + s.durationMs, 0);
  if (plan.sections.length === 0 || plan.sections.length > 30)
    throw new MusicError("bad-request", `A plan carries 1..30 sections; this one has ${plan.sections.length}.`);
  if (totalMs < 3_000 || totalMs > 600_000)
    throw new MusicError("bad-request", `Total duration ${totalMs}ms is outside the vendor's 3s..10min window.`);
  for (const s of plan.sections)
    if (s.durationMs < 3_000 || s.durationMs > 120_000)
      throw new MusicError("bad-request", `Section "${s.name}" is ${s.durationMs}ms; sections run 3s..120s.`);

  return metered("generate", totalMs / 1000, MODEL_ID, () => composeCall(plan, totalMs, timeoutMs));
}

async function composeCall(plan: MusicPlan, totalMs: number, timeoutMs: number): Promise<MusicResult> {
  const key = keyOrThrow();

  const body = {
    model_id: MODEL_ID,
    output_format: OUTPUT_FORMAT,
    composition_plan: { chunks: plan.sections.map(toChunk) },
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "xi-api-key": key, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new MusicError(
      isAbort(e) ? "timeout" : "failed",
      isAbort(e)
        ? `The vendor did not answer within ${timeoutMs / 1000}s.`
        : `The vendor could not be reached: ${errorMessage(e)}`,
    );
  }

  // THE TIMER SPANS THE BODY, NOT JUST THE HEADERS. It used to be cleared in a
  // `finally` on the fetch, which resolves when the RESPONSE HEAD arrives - so
  // the megabyte-scale audio download below ran with no deadline of its own. A
  // vendor that answered 200 and then stalled mid-stream was not a timeout here;
  // it was a handler that sat until the platform's maxDuration killed it, with
  // no error naming the vendor and nothing distinguishing it from a slow render.
  // `signal` is already on the request, and an abort mid-body rejects the body
  // read, so the deadline reaches it for free once the timer is left running.
  let bytes: Buffer;
  try {
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw vendorFailure(res.status, detail, "brief");
    }
    bytes = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    if (e instanceof MusicError) throw e;
    throw new MusicError(
      isAbort(e) ? "timeout" : "bad-response",
      isAbort(e)
        ? `The vendor began answering but did not finish within ${timeoutMs / 1000}s.`
        : `The vendor's response could not be read: ${errorMessage(e)}`,
    );
  } finally {
    clearTimeout(timer);
  }

  if (bytes.length < 1_000)
    throw new MusicError("bad-response", `The vendor returned ${bytes.length} bytes — not audio.`);

  return {
    audio: { b64: bytes.toString("base64"), mime: "audio/mpeg" },
    provenance: {
      vendor: "elevenlabs",
      modelId: MODEL_ID,
      requestedMs: totalMs,
      plan,
      generatedAt: new Date().toISOString(),
    },
  };
}

// ── Raw feature surface (playground) ────────────────────────────────────────
//
// The functions below (and generateSfx, ./elevenSfx.ts) expose the vendor's wire-level features — free plan
// drafting, detailed compose with inpainting storage, section editing via
// chunk references, and text-to-SFX — with the same key handling, timeout and
// error taxonomy as composeMusic. They exist so the playground can exercise
// the feature set exactly as shipped; production surfaces keep going through
// the doctrine-shaped composeMusic path.

/** Draft a composition plan from a prompt — COSTS NO CREDITS, which makes it
 *  the iteration surface: shape the structure for free, spend on renders. */
export async function draftPlan(req: {
  prompt: string;
  lengthMs?: number;
  style?: string;
  negativeStyle?: string;
  sourcePlan?: WirePlan;
}): Promise<WirePlan> {
  // Metered at ZERO seconds, not skipped: the ceiling must never refuse a free
  // call, and the trace must still carry a line for it. `cost=free` on that
  // line is a DECLARED fact with a source (pricing.ts), not an absent number.
  return metered("plan", 0, MODEL_ID, () => draftPlanCall(req));
}

async function draftPlanCall(req: {
  prompt: string;
  lengthMs?: number;
  style?: string;
  negativeStyle?: string;
  sourcePlan?: WirePlan;
}): Promise<WirePlan> {
  const json = await vendorFetch(PLAN_ENDPOINT, {
    prompt: req.prompt,
    model_id: MODEL_ID,
    ...(req.lengthMs ? { music_length_ms: req.lengthMs } : {}),
    ...(req.style ? { style: req.style } : {}),
    ...(req.negativeStyle ? { negative_style: req.negativeStyle } : {}),
    ...(req.sourcePlan ? { source_composition_plan: req.sourcePlan } : {}),
  }, (res) =>
    // An unparseable body is a bad-response below; an aborted one is the deadline.
    (res.json() as Promise<WirePlan>).catch((e: Error) => {
      if (e.name === "AbortError") throw e;
      return null;
    }),
  );
  if (!json || !Array.isArray(json.chunks))
    throw new MusicError("bad-response", "The plan endpoint did not return { chunks: [...] }.");
  return json;
}

/** Split a multipart body into its parts (headers + body bytes). Dependency-
 *  free on purpose, and only as general as the vendor's response needs. */
function splitMultipart(buf: Buffer, boundary: string): { headers: string; body: Buffer }[] {
  const delim = Buffer.from(`--${boundary}`);
  const parts: { headers: string; body: Buffer }[] = [];
  let at = buf.indexOf(delim);
  while (at !== -1) {
    const next = buf.indexOf(delim, at + delim.length);
    if (next === -1) break;
    const chunk = buf.subarray(at + delim.length, next);
    const sep = chunk.indexOf("\r\n\r\n");
    if (sep !== -1) {
      // Trim the leading CRLF after the boundary and the trailing CRLF before
      // the next one.
      const headers = chunk.subarray(0, sep).toString("utf8").trim();
      const body = chunk.subarray(sep + 4, chunk.length - 2);
      parts.push({ headers, body });
    }
    at = next;
  }
  return parts;
}

/**
 * Compose via the detailed endpoint: audio PLUS the vendor's own plan and
 * metadata, and — when `storeForInpainting` — the song id that section edits
 * reference. Accepts either a prompt or a wire plan; a wire plan may mix
 * generation chunks with audio-reference chunks, which is how a section edit
 * keeps the approved sections byte-for-byte.
 */
export async function composeDetailed(req: {
  prompt?: string;
  plan?: WirePlan;
  lengthMs?: number;
  storeForInpainting?: boolean;
}): Promise<DetailedMusicResult> {
  if (!req.prompt === !req.plan)
    throw new MusicError("bad-request", "Send exactly one of prompt / plan.");
  return metered("compose", requestedSeconds(req), MODEL_ID, () => composeDetailedCall(req));
}

/**
 * How much audio a raw compose asks for — the number the ceiling meters.
 *
 * A wire plan states it exactly (generation chunks carry `duration_ms`, kept
 * chunks a range). A prompt with `lengthMs` states it. A prompt with NEITHER
 * lets the vendor choose, and this adapter cannot know what it chose — so it is
 * metered at the vendor's CEILING (10 minutes), which errs high. Erring high is
 * the right direction for a money guard, and it is also why
 * app/api/music/compose/route.ts now requires a length for prompt-only calls:
 * better a stated number than a worst case standing in for one.
 */
export function requestedSeconds(req: { prompt?: string; plan?: WirePlan; lengthMs?: number }): number {
  if (req.plan)
    return (
      req.plan.chunks.reduce((n, c) => {
        if ("duration_ms" in c) return n + c.duration_ms;
        return n + Math.max(c.range.end_ms - c.range.start_ms, 0);
      }, 0) / 1000
    );
  if (typeof req.lengthMs === "number" && req.lengthMs > 0) return req.lengthMs / 1000;
  return 600;
}

async function composeDetailedCall(req: {
  prompt?: string;
  plan?: WirePlan;
  lengthMs?: number;
  storeForInpainting?: boolean;
}): Promise<DetailedMusicResult> {
  return vendorFetch(DETAILED_ENDPOINT, {
    model_id: MODEL_ID,
    output_format: OUTPUT_FORMAT,
    ...(req.prompt ? { prompt: req.prompt } : {}),
    ...(req.plan ? { composition_plan: req.plan } : {}),
    ...(req.lengthMs && req.prompt ? { music_length_ms: req.lengthMs } : {}),
    ...(req.storeForInpainting ? { store_for_inpainting: true } : {}),
  }, async (res) => {
    // The song id travels in a response header; the exact name is treated as
    // vendor-owned, so match any header that carries "song".
    let songId: string | null = null;
    res.headers.forEach((v, k) => {
      if (/song[-_]?id/i.test(k)) songId = v;
    });

    const ctype = res.headers.get("content-type") ?? "";
    let audio: Buffer | null = null;
    let plan: WirePlan | null = null;
    let meta: Record<string, unknown> | null = null;

    if (ctype.includes("multipart")) {
      const boundary = ctype.match(/boundary=([^;]+)/)?.[1]?.replace(/"/g, "");
      if (!boundary) throw new MusicError("bad-response", "Multipart response without a boundary.");
      for (const part of splitMultipart(Buffer.from(await res.arrayBuffer()), boundary)) {
        if (/application\/json/i.test(part.headers)) {
          const j = JSON.parse(part.body.toString("utf8")) as Record<string, unknown>;
          plan = (j.composition_plan as WirePlan) ?? plan;
          songId = (j.song_id as string) ?? songId;
          meta = (j.song_metadata as Record<string, unknown>) ?? j;
        } else if (/audio\//i.test(part.headers)) {
          audio = part.body;
        }
      }
    } else if (ctype.includes("application/json")) {
      const j = (await res.json()) as Record<string, unknown>;
      plan = (j.composition_plan as WirePlan) ?? null;
      songId = (j.song_id as string) ?? songId;
      meta = (j.song_metadata as Record<string, unknown>) ?? j;
      const b64 = (j.audio_base_64 as string) ?? (j.audio as string);
      if (typeof b64 === "string") audio = Buffer.from(b64, "base64");
    } else {
      audio = Buffer.from(await res.arrayBuffer());
    }

    if (!audio || audio.length < 1_000)
      throw new MusicError("bad-response", `No usable audio in the detailed response (content-type ${ctype}).`);
    return { audio: { b64: audio.toString("base64"), mime: "audio/mpeg" }, songId, plan, meta };
  });
}
