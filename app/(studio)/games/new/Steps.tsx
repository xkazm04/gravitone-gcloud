// WHERE A NEW GAME STANDS (spark games S2 WP6b; the look step S3 WP-L4): the four steps as chips - done in emerald,
// the current one lit, the rest ghosts - and, on a game another device owns, whose it is.
import { Chip } from "@gt/ui/components/chip/Chip.tsx";

import s from "./new.module.css";

const STEPS = [
  { id: "title", label: "title" },
  { id: "concepts", label: "three concepts" },
  { id: "look", label: "look" },
  { id: "room", label: "the room" },
] as const;

export type StepId = Exclude<(typeof STEPS)[number]["id"], "room">;

export function Steps({ at, owner }: { readonly at: StepId; readonly owner?: string | undefined }) {
  const i = STEPS.findIndex((x) => x.id === at);
  return (
    <span className={s.steps} aria-label={`step ${i + 1} of ${STEPS.length - 1}`}>
      {STEPS.map((x, k) => (k < i ? <Chip key={x.id} label={x.label} tone="emerald" casing="lower" /> : k === i ? <Chip key={x.id} label={x.label} tone="cyan" casing="lower" dot /> : <Chip key={x.id} label={x.label} ghost casing="lower" />))}
      {owner !== undefined && <Chip label="on" value={owner} tone="violet" casing="lower" name={`owned by ${owner}, read-only`} />}
    </span>
  );
}
