import type { ActorKind } from "./event.ts";

// A CUT'S CREDENTIALS (tiger L1): for every segment of the compiled cut, what made it, what it
// asserts and which human decisions stand behind it, with three answers derived from them. The
// shape follows C2PA's manifest model - ingredients (what made a segment), actions (the op log,
// the gates, the waivers), assertions (the claims a picture makes) - so a later step can sign it
// without remodelling; it is internal JSON, unsigned. Computed, never typed: lib/cut/credentials.ts
// is the one compiler, and a check nothing measured is `unmeasured`, never a pass.

export const CREDENTIALS_VERSION = 1;

/** What made a segment: a vendor's model, a dry stand-in, this box's own code, nothing recorded,
 *  or nothing at all (a gap). */
export type MakerKind = "vendor" | "dry" | "local" | "unrecorded" | "none";

export type CredentialMaker = {
  readonly kind: MakerKind;
  readonly provider?: string;
  readonly model?: string;
  readonly usd?: number;
  /** The job that landed it, when the owning part's log names exactly one landing job. */
  readonly job?: string;
};

/** A card's standing as the figure reads it now (lib/research/standing `citationOf`); `unmeasured`
 *  when the project holds no notebook to read it against; `unsourced` when the figure cites none. */
export type AssertionStanding = "sound" | "low" | "out" | "unmeasured" | "unsourced";

export type CredentialAssertion = {
  readonly layer: string;
  readonly role: string;
  readonly value: string;
  readonly card: string | null;
  readonly standing: AssertionStanding;
  readonly scope?: "in" | "descoped" | "not-taken";
  readonly confidence?: "high" | "medium" | "low";
};

/** A decision that names this segment: a gate packet's keep or reject of its material. */
export type SegmentAction = { readonly act: "keep" | "reject"; readonly packet: string };

export type CredentialSegment = {
  readonly lane: "picture" | "music" | "voice";
  /** The unit (picture), cue (music) or line (voice) the segment stands for. */
  readonly ref: string;
  readonly label: string;
  readonly startS: number;
  readonly durS: number;
  readonly kind: "still" | "take" | "voice" | "gap";
  /** The part whose record holds the material (frames, strips, score, voice), or null. */
  readonly part: string | null;
  /** The material by its content address or take id, never its bytes. */
  readonly ingredient: string | null;
  readonly maker: CredentialMaker;
  readonly dry: boolean;
  readonly assertions: readonly CredentialAssertion[];
  readonly actions: readonly SegmentAction[];
};

export type WaivedView = { readonly renderId: string; readonly rule: string; readonly subject: string; readonly at?: string };

/** One row of the project's decisions. `revert` is an op that put a landing back; `gate` a Board
 *  cull landed; `accept-over-gate` a script version accepted over its blocking gate, its waivers
 *  named (null: written before waivers were named, so its reach is unknown). */
export type CredentialAction = {
  readonly part: string;
  readonly act: "op" | "undo" | "revert" | "land" | "gate" | "accept-over-gate";
  readonly label: string;
  /** Absent on an accept-over-gate: the version records when, not who (its op line does). */
  readonly by?: string;
  readonly actor?: ActorKind;
  readonly at: string;
  readonly undone?: boolean;
  readonly packet?: string;
  readonly job?: { readonly mode: "dry" | "live"; readonly usd: number; readonly provider?: string; readonly model?: string };
  readonly blocking?: readonly string[];
  readonly waived?: readonly WaivedView[] | null;
};

export type CredentialPacketView = {
  readonly id: string;
  /** Candidate ids the packet's commit kept and rejected; null when this side cannot read them. */
  readonly kept: readonly string[] | null;
  readonly rejected: readonly string[] | null;
};

export type CredentialCheck = { readonly id: string; readonly verdict: "pass" | "fail" | "unmeasured"; readonly value?: string };

export type CredentialHeadline = {
  /** YouTube's altered-or-synthetic disclosure: true iff a picture segment's plate is vendor-made. */
  readonly synthetic: boolean;
  /** Picture segments whose maker the records do not name: `synthetic` is unmeasured on them. */
  readonly unrecorded: number;
  readonly figures: { readonly sourced: number; readonly total: number };
  readonly unsourced: number;
  /** Segments held by a dry stand-in. */
  readonly standIns: number;
  /** Dry when every made segment is a stand-in, live when none is; none when nothing is made. */
  readonly mode: "dry" | "live" | "mixed" | "none";
  readonly ops: { readonly operator: number; readonly agent: number };
  readonly waivers: number;
};

export type CutCredentials = {
  readonly v: typeof CREDENTIALS_VERSION;
  /** The EDL these credentials describe (lib/cut/cutDocument.ts `cutDocumentHash`). */
  readonly document: string;
  readonly totalS: number;
  readonly headline: CredentialHeadline;
  readonly segments: readonly CredentialSegment[];
  readonly actions: readonly CredentialAction[];
  readonly packets: readonly CredentialPacketView[];
  readonly checks: readonly CredentialCheck[];
};

/** The credentials as a view carries them: the document and its digest. */
export type CredentialsView = { readonly digest: string; readonly credentials: CutCredentials };
