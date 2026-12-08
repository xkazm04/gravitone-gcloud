import type { Result } from "@gt/domain/errors";
import { NARRATOR, type Game } from "@gt/domain/game";
import type { JobState } from "@gt/domain/job";
import { voiceIdsOf, type SlateRoundView, type VoiceSlate } from "@gt/domain/voiceSlate";
import { loadJob, loadOutputs } from "@gt/kernel/job";
import type { Reader, Store } from "@gt/kernel/store";
import { CREATE_STEP } from "@gt/producers/production-voices/define";

import { slateViewIn } from "../producers/voiceSlateRound.ts";
import { slatesIn, type CastRef } from "../producers/voiceSlates.ts";

// A GAME'S CASTING AS THE ROOM READS IT (spark game-engine WP-V2; the acts are ./cast.ts). Two sizes of one read: a line
// per speaker, which every re-read of the room carries, and one speaker's rounds whole, which only the open board asks
// for. The line's `stamp` moves with anything the board shows, so the board reads again when it does and not otherwise.

/** The create job of a picked designed voice. */
export type CastMaking = { readonly voiceId: string; readonly state: JobState; readonly error?: string };

/** One speaker's newest round in figures. */
export type CastLine = {
  readonly slateId: string;
  readonly n: number;
  readonly voices: number;
  readonly ready: number;
  readonly failed: number;
  readonly kept: number;
  /** What recording it would still buy. */
  readonly characters: number;
  readonly job?: { readonly state: string; readonly done: number; readonly total: number; readonly dry: boolean; readonly error?: string };
  readonly making?: CastMaking;
  readonly stamp: string;
};

/** One speaker's casting whole. */
export type GameCasting = {
  /** Oldest first. */
  readonly rounds: readonly SlateRoundView[];
  /** The rounds' voices that are the speaker's voice now: one, or the same voice kept into a later round. */
  readonly cast: readonly string[];
  readonly making?: CastMaking;
};

const refOf = (slug: string, roleId: string): CastRef => ({ owner: { kind: "game", slug, roleId }, roleId });

const castOf = (g: Game, roleId: string): { readonly voiceId?: string } | undefined => (roleId === NARRATOR ? g.narrator : g.roles.find((r) => r.id === roleId));

type Create = CastMaking & { readonly vendorId?: string };

/** The create jobs of a speaker's slates, oldest first (id `job:production-voices:game-<slug>:<role>:sl-<n>[:a<k>]:create-<voice>`). */
function createsIn(r: Reader, slug: string, roleId: string): readonly Create[] {
  const prefix = `job:production-voices:game-${slug}:${roleId}:sl-`;
  return r.all("SELECT id FROM jobs WHERE substr(id, 1, ?) = ? AND instr(id, ':create-') > 0 ORDER BY n", prefix.length, prefix).map((row): Create => {
    const id = String(row["id"]);
    const { job } = loadJob(r, id);
    const made = loadOutputs(r, id).get(CREATE_STEP)?.value["voiceId"];
    return { voiceId: id.slice(id.lastIndexOf(":create-") + 8), state: job.state, ...(job.error === undefined ? {} : { error: job.error.message }), ...(typeof made === "string" ? { vendorId: made } : {}) };
  });
}

/** The newest pick that has not become a voice: being made, or why it was not. */
function makingOf(creates: readonly Create[]): CastMaking | undefined {
  const last = creates.at(-1);
  if (last === undefined || last.state === "done") return undefined;
  return { voiceId: last.voiceId, state: last.state, ...(last.error === undefined ? {} : { error: last.error }) };
}

function castVoices(slates: readonly VoiceSlate[], creates: readonly Create[], vendorId: string | undefined): readonly string[] {
  if (vendorId === undefined) return [];
  const listed = slates.flatMap((s) => s.candidates.flatMap((c) => (c.source === "library" && c.voiceId === vendorId ? voiceIdsOf(c) : [])));
  return [...listed, ...creates.filter((c) => c.vendorId === vendorId).map((c) => c.voiceId)];
}

/** Every round of one speaker, with the owner's marks. No round is an empty list, not an error. */
export function gameCasting(store: Store, g: Game, roleId: string): Result<GameCasting> {
  return store.read((r): GameCasting => {
    const ref = refOf(g.slug, roleId);
    const slates = slatesIn(r, ref);
    const creates = createsIn(r, g.slug, roleId);
    const making = makingOf(creates);
    return { rounds: slates.map((s) => slateViewIn(r, ref, s)), cast: castVoices(slates, creates, castOf(g, roleId)?.voiceId), ...(making === undefined ? {} : { making }) };
  });
}

/** A round's figures. `seq`: the newest thing on the speaker's record. */
export function lineOf(v: SlateRoundView, making: CastMaking | undefined, seq: number | string): CastLine {
  const marks = v.candidates.flatMap((c) => c.voices.flatMap((x) => (x.mark === undefined ? [] : [x.mark])));
  const in_ = (state: string): number => v.candidates.filter((c) => c.state === state).length;
  return {
    slateId: v.slateId,
    n: v.n,
    voices: v.candidates.length,
    ready: in_("ready"),
    failed: in_("failed"),
    kept: marks.filter((m) => m.verdict === "keep").length,
    characters: v.bill.characters,
    ...(v.job === undefined ? {} : { job: { state: v.job.state, done: v.job.done, total: v.job.total, dry: v.job.dry, ...(v.job.error === undefined ? {} : { error: v.job.error }) } }),
    ...(making === undefined ? {} : { making }),
    stamp: [seq, v.job?.id, v.job?.state, v.job?.done, making?.voiceId, making?.state].join("/"),
  };
}

/** The newest round of every speaker that has one, by role id. */
export function castLines(store: Store, g: Game): Result<Readonly<Record<string, CastLine>>> {
  return store.read((r) => {
    const out: Record<string, CastLine> = {};
    for (const roleId of [...g.roles.map((x) => x.id), NARRATOR]) {
      const seq = r.get("SELECT max(seq) AS n FROM events WHERE subject_id = ?", `game-${g.slug}/${roleId}`)?.["n"];
      if (typeof seq !== "number" && typeof seq !== "bigint") continue;
      const ref = refOf(g.slug, roleId);
      const last = slatesIn(r, ref).at(-1);
      if (last !== undefined) out[roleId] = lineOf(slateViewIn(r, ref, last), makingOf(createsIn(r, g.slug, roleId)), String(seq));
    }
    return out;
  });
}
