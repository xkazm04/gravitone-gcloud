// A DERIVED SHORT'S NOUNS (tiger S3) - the lineage a child carries from its parent, and the
// derived-short contract its Script is held to. Zod-free and client-safe, beside partView.data.ts.
//
// The four rules are the registry's derived-short contract (media-generation, platform-format-
// adaptation, technique derived-short-contract), in its review order: complete alone; the
// withheld thing is a different question; the pointer is explicit and last; no parent
// dependence. No check here can measure them - "the author is structurally the least qualified
// person to detect the failure" - so each reads `unmeasured` until a person decides it.

export const CONTRACT_RULES = ["complete-alone", "withheld-differs", "pointer-last", "no-parent-dependence"] as const;
export type ContractRule = (typeof CONTRACT_RULES)[number];
export type ContractVerdict = "pass" | "fail";

/** Where a derived project came from, pinned at derivation; `moved` is read against the parent now. */
export type LineageView = {
  readonly parentId: string;
  readonly parentTitle: string;
  /** The parent's accepted script version the child was cut from. */
  readonly versionId: string;
  /** The parent's scope digest at derivation (lib/script/derive.ts `scopeDigestOf`). */
  readonly scopeDigest: string;
  /** The focus: a card id, or a beat mark of the parent's adopted candidate. */
  readonly focal: string;
  readonly targetS: number;
  readonly wpm: number;
  /** The claim's closure: the cards the child keeps in scope. */
  readonly closure: readonly string[];
  /** The parent's scope digest or accepted version differs from the pinned ones. */
  readonly moved: boolean;
};

/** A person's decision on one contract rule for one candidate. */
export type ContractDecision = { readonly rule: ContractRule; readonly verdict: ContractVerdict };
