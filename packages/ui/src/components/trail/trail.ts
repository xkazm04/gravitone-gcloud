// The trail's pure reads (./Trail.tsx), shared with the editor and the /kit specimen.
import type { PartChange, PartLogLine } from "@gt/domain/partView";

/** The landing this one is compared with: the next older landing of the same act (its label). */
export function againstOf(lines: readonly PartLogLine[], line: PartLogLine): number | undefined {
  if (line.act !== "land") return undefined;
  const i = lines.indexOf(line);
  return lines.slice(i + 1).find((l) => l.act === "land" && l.label === line.label)?.n;
}

/** A landing a person may revert from the trail: not a gate's cull (the Board's), not an op. */
export const revertible = (l: PartLogLine): boolean => l.act === "land" && !l.gate;

/** A change's place, as a line draws it: `units › u2 › plate › state`. */
export const placeOf = (c: PartChange): string => c.path.join(" › ");

/** A landing's spend as a chip value: `$0.00`. */
export const usdOf = (usd: number): string => `$${usd.toFixed(2)}`;
