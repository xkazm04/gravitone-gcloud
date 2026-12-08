import { z } from "zod";

import { parseAt } from "./door.ts";
import { err, ok, type Result } from "./errors.ts";
import { CAST_MODEL, CAST_SETTINGS, voiceFactsSchema, voiceSettingsSchema, type VoiceFacts } from "./voiceCast.ts";
import { axisKind, charsOf, hasStrayBracket, hasTag, namedIn, strangerTo, untagged } from "./voiceWords.ts";

// A CASTING SLATE (spark game-engine WP-V): the candidates one round hears for one role or narrator, and the lines every
// one of them reads. A model writes it - the game agent through the MCP door, the text seat for a production - and both
// pass `composeSlate`, the one place a slate is made. The standard is the registry's casting-slate-spread and
// audition-line-set: controlled differences, each candidate saying which axis it moves; the same lines for everyone, one
// register each, one of them untagged (a voice whose register needs a tag has to be tagged forever).
//
// A CANDIDATE IS one Voice Library voice, which reads every line, or one description, whose design gives three previews
// of the lines' words run together. Each preview is its own voice, so what is marked and picked is a VOICE (`r1-v2`, or
// `r1-v3-p2`) and not a candidate. Ids carry the slate's number: no two rounds of a role share one.
//
// ROUND TWO starts from the owner's marks. The candidates with a kept voice come along as ANCHORS, unchanged, whose clips
// are the ones already bought; so the lines stay the first round's too, or the anchors could not be compared.

export const SLATE_MAX = { lines: 5, candidates: 10, line: 300, brief: 1200, why: 300, axis: 60, register: 30, description: 800 } as const;
export const SLATE_MIN = { lines: 3, candidates: 4, description: 40 } as const;
/** The text a design call speaks, by the vendor's limits. */
export const DESIGN_TEXT = { min: 100, max: 1000 } as const;
export const DESIGN_PREVIEWS = 3;

/* ── What the Voice Library says of a voice ───────────────────────────────── */

const at = z.string().min(10).max(40);
const word = z.string().min(1).max(60);
export const VOICE_ID = /^[A-Za-z0-9]{8,64}$/;

/** A Voice Library row as it is kept: what a casting reads, and what would refuse the voice. */
export const libraryVoiceSchema = z.strictObject({
  voiceId: z.string().regex(VOICE_ID),
  name: z.string().min(1).max(120),
  ownerId: z.string().min(1).max(128).optional(),
  gender: word.optional(),
  age: word.optional(),
  accent: word.optional(),
  descriptive: word.optional(),
  useCase: word.optional(),
  category: word.optional(),
  language: word.optional(),
  about: z.string().max(240).optional(),
  noticeDays: z.number().int().min(0).optional(),
  /** How many accounts have added it. */
  uses: z.number().int().min(0).optional(),
  /** Its owner asks more than the plan's rate. */
  customRate: z.literal(true).optional(),
  moderated: z.literal(true).optional(),
  endsAt: at.optional(),
});
export type LibraryVoice = z.output<typeof libraryVoiceSchema>;

/** Why a library voice may not be cast; undefined when it may. */
export function libraryRefusal(v: Pick<LibraryVoice, "name" | "customRate" | "moderated" | "endsAt">): string | undefined {
  if (v.customRate === true) return `${v.name} has a custom rate set by its owner`;
  if (v.moderated === true) return `${v.name} is under live moderation, so a line of the script can be refused after it is cast`;
  if (v.endsAt !== undefined) return `${v.name} is withdrawn from the library on ${v.endsAt.slice(0, 10)}`;
  return undefined;
}

/* ── The slate ────────────────────────────────────────────────────────────── */

const lineSchema = z.strictObject({ register: z.string().trim().min(1).max(SLATE_MAX.register), text: z.string().trim().min(1).max(SLATE_MAX.line) });
const why = z.string().trim().min(1).max(SLATE_MAX.why);
const axis = z.string().trim().min(1).max(SLATE_MAX.axis);
const description = z.string().trim().min(SLATE_MIN.description).max(SLATE_MAX.description);
const brief = z.string().trim().min(1).max(SLATE_MAX.brief);

const libraryAsk = z.strictObject({ voiceId: z.string().regex(VOICE_ID, "is not a Voice Library voice id"), why, axis });
const designedAsk = z.strictObject({ description, why, axis });

/** What a model writes. `lines` may be left out after a first round: the lines are then that round's. */
export const slateAskSchema = z.strictObject({
  brief,
  lines: z.array(lineSchema).min(SLATE_MIN.lines).max(SLATE_MAX.lines).optional(),
  candidates: z.array(z.record(z.string(), z.unknown())).min(1).max(SLATE_MAX.candidates),
});

const markSchema = z.strictObject({ voiceId: word, verdict: z.enum(["keep", "no"]).optional(), words: z.string().min(1).max(500).optional() });
const id = z.string().regex(/^r\d{1,4}-v\d{1,2}$/);
const slateId = z.string().regex(/^sl-\d{1,4}$/);
const anchor = z.strictObject({ slateId, candidateId: id });
const candidateSchema = z.discriminatedUnion("source", [
  z.strictObject({ id, source: z.literal("library"), voiceId: z.string().regex(VOICE_ID), voice: voiceFactsSchema, about: z.string().max(240).optional(), why, axis, from: anchor.optional() }),
  /** `previews`: the ones an anchor kept; a new design gives all three. */
  z.strictObject({ id, source: z.literal("designed"), description, why, axis, previews: z.array(z.number().int().min(1).max(DESIGN_PREVIEWS)).min(1).max(DESIGN_PREVIEWS), from: anchor.optional() }),
]);

export const voiceSlateSchema = z.strictObject({
  id: slateId,
  n: z.number().int().positive(),
  brief,
  lines: z.array(lineSchema).min(SLATE_MIN.lines).max(SLATE_MAX.lines),
  candidates: z.array(candidateSchema).min(SLATE_MIN.candidates).max(SLATE_MAX.candidates),
  /** The engine and settings a library voice reads every line with, and so what its pick is cast on. A designed voice is
   *  cast by designedFacts. */
  speech: z.strictObject({ model: z.string().min(1).max(64), settings: voiceSettingsSchema }),
  /** The round it answers, with what the owner said of it. */
  after: z.strictObject({ slateId, marks: z.array(markSchema).max(30) }).optional(),
  by: z.string().min(1).max(200),
  at,
});

export type SlateLine = { readonly register: string; readonly text: string };
export type SlateVerdict = "keep" | "no";
/** The owner's word on one voice. */
export type SlateMark = { readonly voiceId: string; readonly verdict?: SlateVerdict; readonly words?: string };
type Anchor = { readonly slateId: string; readonly candidateId: string };
export type LibraryCandidate = { readonly id: string; readonly source: "library"; readonly voiceId: string; readonly voice: VoiceFacts; readonly about?: string; readonly why: string; readonly axis: string; readonly from?: Anchor };
export type DesignedCandidate = { readonly id: string; readonly source: "designed"; readonly description: string; readonly why: string; readonly axis: string; readonly previews: readonly number[]; readonly from?: Anchor };
export type SlateCandidate = LibraryCandidate | DesignedCandidate;
export type VoiceSlate = {
  readonly id: string;
  readonly n: number;
  readonly brief: string;
  readonly lines: readonly SlateLine[];
  readonly candidates: readonly SlateCandidate[];
  readonly speech: { readonly model: string; readonly settings: { readonly stability: number; readonly similarity: number } };
  readonly after?: { readonly slateId: string; readonly marks: readonly SlateMark[] };
  readonly by: string;
  readonly at: string;
};

export const parseSlate = (raw: unknown): Result<VoiceSlate> => parseAt("voice slate", voiceSlateSchema, raw);

/** What a candidate is called: its library name up to the tagline, or the first words of its description. */
export const candidateName = (c: SlateCandidate): string => (c.source === "library" ? (c.voice.name.split(/\s[-\u2013\u2014|]\s/)[0] ?? c.voice.name).trim() : `Designed: ${c.axis}`);

/** The voices a candidate puts up: itself, or one per preview. */
export const voiceIdsOf = (c: SlateCandidate): readonly string[] => (c.source === "library" ? [c.id] : c.previews.map((p) => `${c.id}-p${p}`));

/** The first untagged line: what the others are levelled against, and the voice's plain read. */
export const plainLineOf = (s: Pick<VoiceSlate, "lines">): number => Math.max(0, s.lines.findIndex((l) => !hasTag(l.text)));

/** What a designed candidate speaks: every line's words, run together. The designer is sent no tags. */
export const designTextOf = (s: Pick<VoiceSlate, "lines">): string => s.lines.map((l) => untagged(l.text)).join(" ");

/* ── Marks ────────────────────────────────────────────────────────────────── */

/** An anchor's marks as its new ids carry them: kept once, it stays kept until the owner says otherwise. */
function inherited(s: VoiceSlate): readonly SlateMark[] {
  return s.candidates.flatMap((c) => {
    const from = c.from;
    return from === undefined ? [] : voiceIdsOf(c).flatMap((v) => (s.after?.marks ?? []).filter((m) => m.voiceId === v.replace(c.id, from.candidateId)).map((m) => ({ ...m, voiceId: v })));
  });
}

/** What the owner has said of a slate's voices: the newest mark of each, over what its anchors brought. A mark with
 *  neither a verdict nor words is one taken back. */
export function marksOf(s: VoiceSlate, said: readonly SlateMark[]): readonly SlateMark[] {
  const held = new Map(inherited(s).map((m) => [m.voiceId, m] as const));
  for (const m of said) held.set(m.voiceId, m);
  return s.candidates.flatMap(voiceIdsOf).flatMap((v) => {
    const m = held.get(v);
    return m === undefined || (m.verdict === undefined && m.words === undefined) ? [] : [m];
  });
}

/* ── The one function that makes a slate ──────────────────────────────────── */

export type SlateInput = {
  /** The model's words, read here through the door. */
  readonly ask: unknown;
  readonly n: number;
  readonly by: string;
  readonly at: string;
  /** The role's own script, when it has one: every sentence of every line must be in it. */
  readonly script?: string;
  /** The plain line's least length, when something besides the casting will speak it. */
  readonly plainMin?: number;
  /** The library rows read for this, by voice id: a voice no search answered is refused. */
  readonly library: ReadonlyMap<string, LibraryVoice>;
  /** The last round heard, and everything said of it. */
  readonly prior?: { readonly slate: VoiceSlate; readonly marks: readonly SlateMark[] };
};

const refused = (m: string): Result<never> => err("refused", `slate: ${m}`);

function lineRefusal(lines: readonly SlateLine[], script: string | undefined, plainMin: number): string | undefined {
  const registers = new Set<string>();
  const texts = new Set<string>();
  for (const [i, l] of lines.entries()) {
    const name = `line ${i + 1} (${l.register})`;
    if (untagged(l.text) === "") return `${name} is tags alone; it has no words to read`;
    if (hasStrayBracket(l.text)) return `${name} has a bracket that is no audio tag; it would be read aloud`;
    if (registers.has(l.register.toLowerCase())) return `${name} repeats a register; each line tests one of its own`;
    if (texts.has(l.text)) return `${name} repeats another line word for word`;
    registers.add(l.register.toLowerCase());
    texts.add(l.text);
    const stranger = script === undefined ? undefined : strangerTo(script, l.text);
    if (stranger !== undefined) return `${name} is not in the role's script: "${stranger}"`;
  }
  const plain = lines.find((l) => !hasTag(l.text));
  if (plain === undefined) return "every line carries a tag; at least one is read plain";
  if (charsOf(plain.text) < plainMin) return `the plain line is ${charsOf(plain.text)} characters and needs ${plainMin}`;
  return undefined;
}

type Fresh = { readonly source: "library"; readonly voiceId: string; readonly why: string; readonly axis: string } | { readonly source: "designed"; readonly description: string; readonly why: string; readonly axis: string };

function freshOf(raw: Readonly<Record<string, unknown>>, i: number): Result<Fresh> {
  const door = `slate: candidate ${i + 1}`;
  if ("voiceId" in raw) {
    const r = parseAt(door, libraryAsk, raw);
    return r.ok ? ok({ source: "library", ...r.value }) : r;
  }
  const r = parseAt(door, designedAsk, raw);
  return r.ok ? ok({ source: "designed", ...r.value }) : r;
}

/** The candidates with a kept voice, as they go on to the next slate. */
function anchorsOf(prior: SlateInput["prior"]): readonly SlateCandidate[] {
  if (prior === undefined) return [];
  const kept = new Set(prior.marks.filter((m) => m.verdict === "keep").map((m) => m.voiceId));
  return prior.slate.candidates.flatMap((c): SlateCandidate[] => {
    const from = { slateId: prior.slate.id, candidateId: c.id };
    if (c.source === "library") return kept.has(c.id) ? [{ ...c, from }] : [];
    const previews = c.previews.filter((p) => kept.has(`${c.id}-p${p}`));
    return previews.length === 0 ? [] : [{ ...c, previews, from }];
  });
}

const sameLines = (a: readonly SlateLine[], b: readonly SlateLine[]): boolean => a.length === b.length && a.every((l, i) => l.text === b[i]?.text && l.register === b[i]?.register);

/** What a candidate is, whoever proposed it: one voice, or one description. */
const identityOf = (c: Fresh | SlateCandidate): string => (c.source === "library" ? c.voiceId : c.description.toLowerCase().replace(/\s+/g, " "));

/** A slate from a model's words, or the sentence that refuses it. Nothing is bought, marked or picked here. */
export function composeSlate(i: SlateInput): Result<VoiceSlate> {
  const asked = parseAt("slate", slateAskSchema, i.ask);
  if (!asked.ok) return asked;
  const ask = asked.value;
  const anchors = anchorsOf(i.prior);
  const lines = ask.lines ?? i.prior?.slate.lines;
  if (lines === undefined) return refused(`a first round needs its ${SLATE_MIN.lines}-${SLATE_MAX.lines} lines`);
  if (anchors.length > 0 && i.prior !== undefined && !sameLines(lines, i.prior.slate.lines)) return refused(`${anchors.map(candidateName).join(", ")} came along from ${i.prior.slate.id} with the lines already read; leave \`lines\` out, or send the same ones`);
  const bad = lineRefusal(lines, i.script, i.plainMin ?? 1);
  if (bad !== undefined) return refused(bad);

  const fresh: Fresh[] = [];
  const seen = new Map(anchors.map((c) => [identityOf(c), candidateName(c)] as const));
  for (const [k, raw] of ask.candidates.entries()) {
    const c = freshOf(raw, k);
    if (!c.ok) return c;
    const name = `candidate ${k + 1}`;
    const twin = seen.get(identityOf(c.value));
    if (twin !== undefined) return refused(`${name} is the same voice as ${twin}`);
    seen.set(identityOf(c.value), name);
    if (c.value.source === "designed") {
      const who = namedIn(c.value.description);
      if (who !== undefined) return refused(`${name} describes its voice by "${who}", which reads as a person; say what is heard instead`);
    } else {
      const row = i.library.get(c.value.voiceId);
      if (row === undefined) return err("not-found", `slate: ${name}: no recent library search answered the voice ${c.value.voiceId}; search for it first`);
      const no = libraryRefusal(row);
      if (no !== undefined) return refused(`${name}: ${no}`);
    }
    fresh.push(c.value);
  }
  const all: readonly (SlateCandidate | Fresh)[] = [...anchors, ...fresh];
  if (all.length < SLATE_MIN.candidates || all.length > SLATE_MAX.candidates) return refused(`a round hears ${SLATE_MIN.candidates}-${SLATE_MAX.candidates} candidates, this one ${all.length}${anchors.length === 0 ? "" : ` with the ${anchors.length} kept`}`);
  if (new Set(all.map((c) => axisKind(c.axis))).size < 2) return refused(`all ${all.length} candidates are one kind of voice (${all[0]?.axis ?? ""}); spread them over at least two axes`);
  const text = charsOf(designTextOf({ lines }));
  if (text > DESIGN_TEXT.max) return refused(`the lines are ${text} characters together; a designed voice reads at most ${DESIGN_TEXT.max}`);
  if (text < DESIGN_TEXT.min && all.some((c) => c.source === "designed")) return refused(`the lines are ${text} characters together; a designed voice needs ${DESIGN_TEXT.min} to read`);

  const speech = { model: CAST_MODEL, settings: CAST_SETTINGS };
  const idOf = (k: number): string => `r${i.n}-v${k + 1}`;
  const candidates = [...anchors.map((c, k): SlateCandidate => ({ ...c, id: idOf(k) })), ...fresh.map((c, j): SlateCandidate => {
    const k = anchors.length + j;
    if (c.source === "designed") return { id: idOf(k), ...c, previews: Array.from({ length: DESIGN_PREVIEWS }, (_, p) => p + 1) };
    const row = i.library.get(c.voiceId);
    const voice: VoiceFacts = { source: "library", name: row?.name ?? c.voiceId, ...speech, ...(row?.ownerId === undefined ? {} : { ownerId: row.ownerId }), ...(row?.noticeDays === undefined ? {} : { noticeDays: row.noticeDays }) };
    return { id: idOf(k), ...c, voice, ...(row?.about === undefined ? {} : { about: row.about }) };
  })];
  return parseSlate({ id: `sl-${i.n}`, n: i.n, brief: ask.brief, lines, candidates, speech, ...(i.prior === undefined ? {} : { after: { slateId: i.prior.slate.id, marks: i.prior.marks } }), by: i.by, at: i.at });
}

/* ── A round as a screen or an agent reads it ─────────────────────────────── */

/** What a round still has to buy. `characters` is the text sent, tags included, and three readings of it for a design. */
export type SlateBill = { readonly candidates: readonly { readonly id: string; readonly name: string; readonly characters: number }[]; readonly characters: number };

/** One clip: a line by its index, or (`line` absent) a design's preview, which reads them all. */
export type SlateClip = { readonly line?: number; readonly url: string; readonly lufs: number };
export type SlateVoice = { readonly id: string; readonly clips: readonly SlateClip[]; readonly mark?: SlateMark };
export type SlateCandidateView = {
  readonly id: string;
  readonly source: "library" | "designed";
  readonly name: string;
  readonly why: string;
  readonly axis: string;
  /** The library's words on the voice, or the description it was designed from. */
  readonly about?: string;
  readonly state: "waiting" | "ready" | "failed";
  /** Why it has no clips; the others are not held up by it. */
  readonly error?: string;
  /** The slate it was kept from. */
  readonly keptFrom?: string;
  readonly voices: readonly SlateVoice[];
};
export type SlateRoundView = {
  readonly slateId: string;
  readonly n: number;
  readonly at: string;
  readonly brief: string;
  readonly lines: readonly SlateLine[];
  readonly speech: VoiceSlate["speech"];
  readonly after?: VoiceSlate["after"];
  readonly candidates: readonly SlateCandidateView[];
  /** What a confirm would buy now; zero characters when every candidate is heard. */
  readonly bill: SlateBill;
  /** The newest recording of it; absent until the owner confirms one. */
  readonly job?: { readonly id: string; readonly state: string; readonly done: number; readonly total: number; readonly dry: boolean; readonly error?: string };
  readonly creditsUsed: number;
  /** Where the figure comes from, the weakest of its calls. */
  readonly creditsRead: "character-cost-header" | "subscription-delta" | "unread";
  /** Calls whose cost the vendor did not say, so `creditsUsed` is short by them. */
  readonly unreadCalls: number;
};
