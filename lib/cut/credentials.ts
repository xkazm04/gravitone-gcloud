import { CREDENTIALS_VERSION, type CredentialAction, type CredentialAssertion, type CredentialCheck, type CredentialMaker, type CredentialPacketView, type CredentialSegment, type CutCredentials, type SegmentAction, type WaivedView } from "@gt/domain/partView";
import type { PartLogJob, PartLogLine } from "@gt/domain/partView";

import { canonicalJson, cutDocumentHash, textHash, type AudioSegment, type CutDocument, type PictureSegment } from "@/lib/cut/cutDocument";
import { citationOf, standingOf, type CardStanding } from "@/lib/research/standing";

// EVERY CUT SHIPS WITH CREDENTIALS (tiger L1; registry video-assembly "the cut tells the truth about
// itself", evidence-bound-visuals "the grade travels, or the citation launders"). One pure compiler
// over what the production already holds and digests: the compiled EDL (./cutDocument.ts), the
// project's step records, every part's op log, the jobs those logs name, and the gate packets.
//
//   WHAT MADE IT - read from the record that holds the segment's material: a frames plate's model
//     and cost (`dry stand-in` is a stand-in, any other model a vendor's), a strip card's capture
//     engine (this box's code), a voice take's engine, a cue's take engine. A plate that names no
//     model is `unrecorded`: the synthetic disclosure is unmeasured on it, never assumed false.
//   WHAT IT ASSERTS - each figure and fact-bound layer drawn on a still, with its card's standing
//     NOW (lib/research/standing): sound, low, out; unmeasured when no notebook exists to read it
//     against; unsourced when the figure cites nothing.
//   WHO DECIDED - the op log of every part but the cut's own landings (an export is not a decision
//     about the content, and leaving it out is what makes a re-export byte-identical), each Board
//     cull with its keeps and rejects, each script accepted over its gate with the findings waived.
//
// The material is named by content address or take id, never by bytes: the export compiles plates
// as data: URLs for ffmpeg, and none of that may reach a stored document. `document` is the EDL's
// hash as the caller compiled it. Same inputs, same bytes (`credentialsJson` sorts keys at every
// depth); `credentialsDigest` is over that form.

type Obj = Readonly<Record<string, unknown>>;
export type CredentialRecords = ReadonlyMap<string, Obj>;
/** One part's log, newest first as the trail reads it (`part` is the part's kind). */
export type CredentialLog = {
  readonly part: string;
  readonly lines: readonly PartLogLine[];
  /** A cull's packet by line number, where its label does not spell it (`gate <packet>` does). */
  readonly gates?: Readonly<Record<number, string>>;
};
export type CredentialJobs = Readonly<Record<string, PartLogJob>>;
export type CredentialPacket = CredentialPacketView;

const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const objOf = (x: unknown): Obj => (isObj(x) ? x : {});
const listOf = (x: unknown): readonly unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string | undefined => (typeof x === "string" && x !== "" ? x : undefined);
const num = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
const shaOf = (x: unknown): string | undefined => str(objOf(x)["sha256"]);
const DRY_PLATE = "dry stand-in";

/* ── what made it ─────────────────────────────────────────────────────────── */

/** An engine view (a take's, a strips run's): dry by its mode, else the given kind. */
function engineMaker(e: unknown, made: "vendor" | "local"): CredentialMaker {
  if (!isObj(e)) return { kind: "unrecorded" };
  const provider = str(e["provider"]);
  const model = str(e["model"]);
  const usd = num(e["usd"]);
  const named = { ...(provider === undefined ? {} : { provider }), ...(model === undefined ? {} : { model }), ...(usd === undefined ? {} : { usd }) };
  return e["mode"] === "dry" ? { kind: "dry", ...named } : provider === undefined && model === undefined ? { kind: "unrecorded" } : { kind: made, ...named };
}

function plateMaker(plate: Obj): CredentialMaker {
  const model = str(plate["model"]);
  if (model === DRY_PLATE) return { kind: "dry", provider: "dry", model: "stand-in" };
  if (model === undefined) return { kind: "unrecorded" };
  const usd = num(plate["costUsd"]);
  return { kind: "vendor", model, ...(usd === undefined ? {} : { usd }) };
}

/** A part's one landing job, when its log names exactly one: then every segment it holds was landed by it. */
function soleJob(logs: readonly CredentialLog[], jobs: CredentialJobs, part: string): { readonly id: string; readonly job?: PartLogJob } | undefined {
  const lands = [...new Set((logs.find((l) => l.part === part)?.lines ?? []).filter((l) => l.act === "land" && !l.gate).map((l) => l.by))];
  if (lands.length !== 1 || lands[0] === undefined) return undefined;
  const id = lands[0];
  const job = jobs[id];
  return job === undefined ? { id } : { id, job };
}

const withJob = (m: CredentialMaker, sole: ReturnType<typeof soleJob>): CredentialMaker => {
  if (sole === undefined || m.kind === "none" || m.kind === "unrecorded") return m;
  const provider = m.provider ?? (m.kind === "dry" ? undefined : sole.job?.provider);
  return { ...m, ...(provider === undefined ? {} : { provider }), job: sole.id };
};

/* ── what it asserts ──────────────────────────────────────────────────────── */

type Layer = { readonly id: string; readonly factId?: string; readonly hidden?: boolean };

function assertion(layer: Layer & { readonly role: string; readonly value: string }, st: ReadonlyMap<string, CardStanding> | null): CredentialAssertion {
  const card = layer.factId ?? null;
  const base = { layer: layer.id, role: layer.role, value: layer.value, card };
  if (card === null) return { ...base, standing: "unsourced" };
  if (st === null) return { ...base, standing: "unmeasured" };
  const s = st.get(card);
  return { ...base, standing: citationOf(st, card), ...(s === undefined ? {} : { scope: s.scope, ...(s.confidence === undefined ? {} : { confidence: s.confidence }) }) };
}

function assertionsOf(seg: PictureSegment, st: ReadonlyMap<string, CardStanding> | null): CredentialAssertion[] {
  if (seg.kind !== "still") return [];
  const texts = seg.layers.texts.filter((t) => t.role === "figure" || t.factId !== undefined).map((t) => assertion({ id: t.id, role: t.role, value: t.value, ...(t.factId === undefined ? {} : { factId: t.factId }) }, st));
  const marks = seg.layers.elements.filter((e) => e.factId !== undefined).map((e) => assertion({ id: e.id, role: e.kind, value: e.label, ...(e.factId === undefined ? {} : { factId: e.factId }) }, st));
  return [...marks, ...texts];
}

/* ── segments ─────────────────────────────────────────────────────────────── */

type Ctx = {
  readonly records: CredentialRecords;
  readonly logs: readonly CredentialLog[];
  readonly jobs: CredentialJobs;
  readonly packets: ReadonlyMap<string, CredentialPacket>;
  readonly standing: ReadonlyMap<string, CardStanding> | null;
};

const keptBy = (c: Ctx, candidate: string): SegmentAction[] => [...c.packets.values()].filter((p) => p.kept?.includes(candidate) === true).map((p) => ({ act: "keep" as const, packet: p.id }));

function pictureSegment(c: Ctx, seg: PictureSegment): CredentialSegment {
  const base = { lane: "picture" as const, ref: seg.unitRef, label: seg.label, startS: seg.startS, durS: seg.durS, kind: seg.kind };
  const unit = listOf(objOf(c.records.get("frames"))["units"]).map(objOf).find((u) => u["id"] === seg.unitRef);
  if (unit !== undefined) {
    const plate = objOf(unit["plate"]);
    const rejected = str(objOf(plate["rejected"])["packetId"]);
    const actions: SegmentAction[] = [...keptBy(c, seg.unitRef), ...(rejected === undefined ? [] : [{ act: "reject" as const, packet: rejected }])];
    if (seg.kind === "gap") return { ...base, part: "frames", ingredient: null, maker: { kind: "none" }, dry: false, assertions: [], actions };
    const maker = withJob(plateMaker(plate), soleJob(c.logs, c.jobs, "frames"));
    const sha = shaOf(plate["blob"]);
    return { ...base, part: "frames", ingredient: sha === undefined ? (str(plate["src"]) ?? null) : `sha256:${sha}`, maker, dry: maker.kind === "dry", assertions: assertionsOf(seg, c.standing), actions };
  }
  const strips = objOf(c.records.get("strips"));
  const card = listOf(strips["cards"]).map(objOf).find((x) => x["id"] === seg.unitRef);
  if (card === undefined || seg.kind === "gap") return { ...base, part: card === undefined ? null : "strips", ingredient: null, maker: { kind: "none" }, dry: false, assertions: [], actions: [] };
  const maker = withJob(engineMaker(strips["engine"], "local"), soleJob(c.logs, c.jobs, "strips"));
  const sha = shaOf(card["blob"]);
  return { ...base, part: "strips", ingredient: sha === undefined ? null : `sha256:${sha}`, maker, dry: maker.kind === "dry", assertions: [], actions: [] };
}

function audioSegment(c: Ctx, seg: AudioSegment): CredentialSegment {
  const base = { lane: seg.lane, ref: seg.ref, label: seg.label, startS: seg.startS, durS: seg.durS, kind: seg.kind };
  if (seg.lane === "voice") {
    const voice = objOf(c.records.get("voice"));
    const active = str(objOf(objOf(voice["byLine"])[seg.ref])["active"]);
    const take = active === undefined ? undefined : objOf(objOf(voice["takes"])[active]);
    if (seg.kind === "gap" || take === undefined) return { ...base, part: c.records.has("voice") ? "voice" : null, ingredient: null, maker: { kind: "none" }, dry: false, assertions: [], actions: [] };
    const maker = engineMaker(take["engine"], "vendor");
    return { ...base, part: "voice", ingredient: seg.kind === "voice" ? `sha256:${seg.sha256}` : `take:${active ?? ""}`, maker, dry: maker.kind === "dry", assertions: [], actions: [] };
  }
  const spot = listOf(objOf(c.records.get("score"))["spots"]).map(objOf).find((s) => s["id"] === seg.ref);
  const takeId = str(spot?.["activeTakeId"]);
  const actions = takeId === undefined ? [] : keptBy(c, `${seg.ref}/${takeId}`);
  if (seg.kind === "gap" || spot === undefined || takeId === undefined) return { ...base, part: spot === undefined ? null : "score", ingredient: null, maker: { kind: "none" }, dry: false, assertions: [], actions };
  const maker = engineMaker(objOf(objOf(spot["takeMeta"])[takeId])["engine"], "vendor");
  const sha = shaOf(objOf(spot["takeBlobs"])[takeId]);
  return { ...base, part: "score", ingredient: sha === undefined ? `take:${takeId}` : `sha256:${sha}`, maker, dry: maker.kind === "dry", assertions: [], actions };
}

/* ── who decided ──────────────────────────────────────────────────────────── */

const GATE = /^gate (.+)$/;

function logActions(logs: readonly CredentialLog[], jobs: CredentialJobs): CredentialAction[] {
  return logs.flatMap((log) =>
    [...log.lines]
      // The cut's own landings are its exports: not a decision about the content.
      .filter((l) => !(log.part === "cut" && l.act === "land"))
      .sort((a, b) => a.n - b.n)
      .map((l): CredentialAction => {
        const base = { part: log.part, label: l.label, by: l.by, actor: l.actor, at: l.at };
        if (l.gate) {
          const packet = log.gates?.[l.n] ?? GATE.exec(l.label)?.[1];
          return { ...base, act: "gate", ...(packet === undefined ? {} : { packet }) };
        }
        if (l.act === "land") {
          const job = l.job ?? jobs[l.by];
          return { ...base, act: "land", ...(job === undefined ? {} : { job }) };
        }
        if (l.act === "undo") return { ...base, act: "undo" };
        return { ...base, act: l.label.startsWith("revert ") ? "revert" : "op", undone: l.undone };
      }),
  );
}

/** Every script version accepted over its gate, its waivers by name (null: an unnamed waiver). */
function waiverActions(records: CredentialRecords): CredentialAction[] {
  return listOf(objOf(records.get("script-versions"))["accepted"])
    .map(objOf)
    .flatMap((v): CredentialAction[] => {
      const o = v["override"];
      if (!isObj(o)) return [];
      const waived = Array.isArray(o["waived"])
        ? o["waived"].map(objOf).map((w): WaivedView => ({ renderId: str(w["renderId"]) ?? "", rule: str(w["rule"]) ?? "", subject: str(w["subject"]) ?? "", ...(str(w["at"]) === undefined ? {} : { at: str(w["at"]) ?? "" }) }))
        : null;
      const at = num(o["at"]);
      return [{ part: "script", act: "accept-over-gate", label: str(v["label"]) ?? str(v["id"]) ?? "", at: at === undefined ? "" : new Date(at).toISOString(), blocking: listOf(o["blocking"]).flatMap((b) => (typeof b === "string" ? [b] : [])), waived }];
    });
}

/* ── the document ─────────────────────────────────────────────────────────── */

/**
 * The credentials of one compiled cut.
 *
 * @param doc      the EDL as the caller compiled it (its hash is `document`)
 * @param records  the project's step records (frames, strips, voice, score, research, script)
 * @param opRows   every part's log, by part kind
 * @param jobs     job id -> what the job was (a log line that already carries its job wins)
 * @param packets  the gate packets this side can read, with their commit's keeps and rejects
 */
export function compileCredentials(doc: CutDocument, records: CredentialRecords, opRows: readonly CredentialLog[], jobs: CredentialJobs, packets: readonly CredentialPacket[]): CutCredentials {
  const actions = [...logActions(opRows, jobs), ...waiverActions(records)];
  const named = new Set<string>([...packets.map((p) => p.id), ...actions.flatMap((a) => (a.packet === undefined ? [] : [a.packet]))]);
  for (const u of listOf(objOf(records.get("frames"))["units"])) {
    const p = str(objOf(objOf(objOf(u)["plate"])["rejected"])["packetId"]);
    if (p !== undefined) named.add(p);
  }
  const given = new Map(packets.map((p) => [p.id, p]));
  const known = [...named].sort().map((id): CredentialPacket => given.get(id) ?? { id, kept: null, rejected: null });
  const c: Ctx = { records, logs: opRows, jobs, packets: new Map(known.map((p) => [p.id, p])), standing: standingOf(records) };
  const segments = [...doc.picture.map((s) => pictureSegment(c, s)), ...doc.audio.map((s) => audioSegment(c, s))];
  const picture = segments.filter((s) => s.lane === "picture");
  const figures = segments.flatMap((s) => s.assertions.filter((a) => a.role === "figure"));
  const sourced = figures.filter((a) => a.card !== null).length;
  const made = segments.filter((s) => s.maker.kind !== "none");
  const standIns = made.filter((s) => s.dry).length;
  const unrecorded = picture.filter((s) => s.maker.kind === "unrecorded").length;
  const ops = actions.filter((a) => a.act === "op" || a.act === "revert").filter((a) => a.undone !== true);
  const checks: CredentialCheck[] = [
    ...doc.finish.map((f) => ({ id: f.id, verdict: f.verdict, value: f.value })),
    // Nobody reviews the assembled surface for positional claims (evidence-bound-visuals: asset
    // review does not cover them, by construction) - so it is said to be unmeasured.
    { id: "assembled-review", verdict: "unmeasured" },
    ...(unrecorded === 0 ? [] : [{ id: "synthetic", verdict: "unmeasured" as const, value: `${unrecorded} unrecorded` }]),
  ];
  return {
    v: CREDENTIALS_VERSION,
    document: cutDocumentHash(doc),
    totalS: doc.totalS,
    headline: {
      synthetic: picture.some((s) => s.maker.kind === "vendor"),
      unrecorded,
      figures: { sourced, total: figures.length },
      unsourced: figures.length - sourced,
      standIns,
      mode: made.length === 0 ? "none" : standIns === made.length ? "dry" : standIns === 0 ? "live" : "mixed",
      ops: { operator: ops.filter((a) => a.actor === "operator").length, agent: ops.filter((a) => a.actor === "agent").length },
      waivers: actions.filter((a) => a.act === "accept-over-gate").length,
    },
    segments,
    actions,
    packets: known,
    checks,
  };
}

/** The credentials' one serialisation: keys sorted at every depth. */
export const credentialsJson = (c: CutCredentials): string => canonicalJson(c);
export const credentialsDigest = (c: CutCredentials): string => textHash(credentialsJson(c));
