import { parseAt } from "@gt/domain/door";
import { ok, type Result } from "@gt/domain/errors";
import { jobIdSchema } from "@gt/domain/ids";
import { ROUND_VOICES, type CastJob, type CastRound, type CharacterCandidate, type CharacterId, type Production, type ProductionId, type VoiceCandidate } from "@gt/domain/production";
import { plainLineOf, type SlateRoundView } from "@gt/domain/voiceSlate";
import { characterUses, readCharacter } from "@gt/kernel/characters/store";
import { get } from "@gt/kernel/job";
import { castJobsOf, type StoredCandidate, type StoredRound } from "@gt/kernel/productions/cast";
import type { Reader, Store } from "@gt/kernel/store";

import { voiceRoundOf, voicesRequestOf } from "./voiceRoundRead.ts";
import { slateViewIn } from "./voiceSlateRound.ts";
import { refOf } from "./voiceSlates.ts";

// A CASTING ROUND AS THE SCREEN READS IT: its faces, its voices (five designed, or a slate's), the credits as the API read
// them and the jobs behind it. ./productionCast.ts makes the rounds.

function jobView(store: Store, id: string | undefined): CastJob | undefined {
  if (id === undefined) return undefined;
  const parsed = parseAt("job id", jobIdSchema, id);
  if (!parsed.ok) return undefined;
  const r = get(store, parsed.value);
  if (!r.ok) return undefined;
  const j = r.value.job;
  return { id, state: j.state, done: j.progress.done, total: j.progress.total, ...(j.progress.stage === undefined ? {} : { step: j.progress.stage }), ...(j.error === undefined ? {} : { error: j.error.message }) };
}

function usedBeforeOf(r: Reader, characterId: CharacterId): Extract<CharacterCandidate, { readonly origin: "reused" }>["usedBefore"] {
  const uses = characterUses(r, characterId);
  if (uses.length > 0) return [...uses];
  const c = readCharacter(r, characterId);
  // The contract asks for a line; the absence of a use is written as what it is.
  return [{ label: "in the library, not cast in a production yet", at: c?.createdAt ?? "unknown" }];
}

function candidateView(r: Reader, c: StoredCandidate): CharacterCandidate {
  const id = `c-${c.slot}`;
  if (c.origin === "reused" && c.characterId !== undefined && c.card !== undefined) {
    return { id, origin: "reused", characterId: c.characterId, card: c.card, images: [...c.images], usedBefore: usedBeforeOf(r, c.characterId), ...(c.match === undefined ? {} : { match: c.match }) };
  }
  const card = c.card ?? { name: "new design", look: "not designed yet", personality: "waiting on its card" };
  return { id, origin: "new", card, images: [...c.images], state: c.state, ...(c.error === undefined ? {} : { error: c.error }) };
}

type VoicesView = { readonly voices: VoiceCandidate[]; readonly creditsUsed: number; readonly creditsRead: CastRound["creditsRead"]; readonly unreadCalls?: number; readonly slateId?: string };

/** A slate's voices on the round's own shape: one preview each, the plain line's for a library voice. */
function slateVoices(v: SlateRoundView): VoicesView {
  const plain = plainLineOf(v);
  const voices = v.candidates.flatMap((c) =>
    c.voices.map((x, i): VoiceCandidate => {
      const clip = x.clips.find((k) => k.line === undefined || k.line === plain);
      return { id: x.id, label: c.voices.length === 1 ? c.name : `${c.name} ${i + 1}`, design: c.about ?? c.why, ...(clip === undefined ? {} : { preview: { url: clip.url, lufs: clip.lufs } }), ...(c.error === undefined ? {} : { error: c.error }) };
    }),
  );
  return { voices, creditsUsed: v.creditsUsed, creditsRead: v.creditsRead, slateId: v.slateId, ...(v.unreadCalls === 0 ? {} : { unreadCalls: v.unreadCalls }) };
}

function designedVoices(store: Store, round: StoredRound, brief: string): VoicesView {
  const voices = Array.from({ length: ROUND_VOICES }, (_, i): VoiceCandidate => ({ id: `voice-${i + 1}`, label: `Voice ${i + 1}`, design: brief }));
  const live = voiceRoundOf(store, round.voiceJobId);
  if (!live.ok) return { voices, creditsUsed: 0, creditsRead: "unread" };
  for (const v of live.value.voices) {
    const i = Number(v.id.split("-")[1]) - 1;
    if (i >= 0 && i < voices.length) voices[i] = v;
  }
  const { creditsUsed, creditsRead, unreadCalls } = live.value;
  return { voices, creditsUsed, creditsRead, ...(unreadCalls === undefined ? {} : { unreadCalls }) };
}

function voicesView(store: Store, round: StoredRound, brief: string): Result<VoicesView> {
  const req = voicesRequestOf(store, round.voiceJobId);
  let v: VoicesView;
  if (req.ok && req.value.act === "slate") {
    const { slate } = req.value;
    const ref = refOf(req.value);
    if (!ref.ok) return ref;
    const read = store.read((r) => slateViewIn(r, ref.value, slate));
    if (!read.ok) return read;
    v = slateVoices(read.value);
  } else v = designedVoices(store, round, brief);
  const heard = v.voices.map((x) => {
    const heardAt = round.heard[x.id];
    return heardAt === undefined ? x : { ...x, heardAt };
  });
  return ok({ ...v, voices: heard });
}

/** One stored round as the screen reads it: 5 characters, its voices, credits as the API read them, the jobs behind it. */
export function castRoundView(store: Store, p: Production, round: StoredRound): Result<CastRound> {
  const brief = p.roles.find((r) => r.id === round.roleId)?.brief ?? round.roleId;
  const characters = store.read((r) => round.candidates.map((c) => candidateView(r, c)));
  if (!characters.ok) return characters;
  const voices = voicesView(store, round, brief);
  if (!voices.ok) return voices;
  const voice = voices.value;
  const role = p.roles.find((r) => r.id === round.roleId);
  const created = role?.cast?.roundId === round.id && round.pickVoice !== undefined ? voice.voices.map((v) => (v.id === round.pickVoice ? { ...v, createdVoiceId: role.cast?.voiceId ?? "" } : v)) : voice.voices;
  const drawJob = jobView(store, round.drawJobId);
  const voiceJob = jobView(store, round.voiceJobId);
  const createJob = role?.cast === undefined ? jobView(store, round.createJobId) : undefined;
  return ok({
    id: round.id,
    productionId: p.id,
    roleId: round.roleId,
    at: round.at,
    characters: characters.value,
    voices: created,
    picks: { ...(round.pickCharacter === undefined ? {} : { character: round.pickCharacter }), ...(round.pickVoice === undefined ? {} : { voice: round.pickVoice }) },
    creditsUsed: voice.creditsUsed,
    creditsRead: voice.creditsRead,
    ...(round.saveToLibrary ? { saveToLibrary: true as const } : {}),
    ...(round.dry ? { dry: true as const } : {}),
    ...(voice.slateId === undefined ? {} : { slateId: voice.slateId }),
    ...(voice.unreadCalls === undefined ? {} : { unreadCalls: voice.unreadCalls }),
    ...(drawJob === undefined ? {} : { drawJob }),
    ...(voiceJob === undefined ? {} : { voiceJob }),
    ...(createJob === undefined ? {} : { createJob }),
  });
}

export function castJobsView(store: Store, id: ProductionId): Readonly<Record<string, CastJob>> {
  const jobs = store.read((r) => castJobsOf(r, id));
  if (!jobs.ok) return {};
  const out: Record<string, CastJob> = {};
  for (const [k, v] of Object.entries(jobs.value)) {
    const j = jobView(store, v);
    if (j !== undefined) out[k] = j;
  }
  return out;
}
