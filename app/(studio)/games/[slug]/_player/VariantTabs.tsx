"use client";

// THE A/B/C STRIP of a prototyped host (spark games S3, /prototype Phase 2). Throwaway: exempt from the catalog rule
// because Phase 5 deletes it with the variants it switches. Shared by the player and the Look department.
import t from "./tabs.module.css";

export const VARIANTS = ["A", "B", "C"] as const;
export type Variant = (typeof VARIANTS)[number];

export function VariantTabs({ value, onChange, label }: { readonly value: Variant; readonly onChange: (v: Variant) => void; readonly label: string }) {
  return (
    <div className={t.tabs} role="tablist" aria-label={label}>
      {VARIANTS.map((v) => (
        <button key={v} type="button" role="tab" aria-selected={v === value} className={t.tab} onClick={(e) => {
            onChange(v);
            // drop focus so Space and the number keys go to the player, not back to this tab
            e.currentTarget.blur();
          }}>
          {v}
        </button>
      ))}
    </div>
  );
}
