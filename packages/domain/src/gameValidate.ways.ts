import type { Screen } from "./game.ts";

// THE WAYS OUT OF ONE SCREEN, for ./gameValidate.ts (spark game-engine WP-A).
//
//   may-strand          every way out carries a condition (`when`, or `once`), so a player may stand there with none
//                       open. Read off the screen alone: two choices that split on one flag always leave one open and
//                       are still named here, because only the state search (./gameExplore.ts) can tell. An
//                       unconditional route settles it without a search;
//   ending-has-choices  an ending has no way on, so its choices and routes are never given;
//   duplicate-id        two lines of one id, or two ways of one id. Choices and routes are one list here: a walk's
//                       future (./gameRun.ts) names either by its id alone;
//   timer-choice-gated  the timer takes its choice whatever the player did, so the choice must be there and open.

// Spelled locally, not imported from ./gameValidate.ts (an import cycle); each kind is a member of FINDING_KINDS.
type Hit = { readonly kind: "may-strand" | "ending-has-choices" | "duplicate-id" | "timer-choice-gated"; readonly screenId: string; readonly at?: string; readonly message: string };
type Emit = (f: Hit) => void;

function duplicates(s: Screen, what: string, ids: readonly string[], emit: Emit): void {
  const seen = new Set<string>();
  const said = new Set<string>();
  for (const id of ids) {
    if (seen.has(id) && !said.has(id)) {
      said.add(id);
      emit({ kind: "duplicate-id", screenId: s.id, at: id, message: `Two ${what} on ${s.id} share the id \`${id}\`.` });
    }
    seen.add(id);
  }
}

export function wayFindings(s: Screen, emit: Emit): void {
  const routes = s.next ?? [];
  const ways = s.choices.length + routes.length;
  if (s.ending !== undefined && ways > 0)
    emit({ kind: "ending-has-choices", screenId: s.id, message: `${s.id} is the ending "${s.ending.name}" and still holds ${[...s.choices, ...routes].map((w) => `\`${w.id}\``).join(", ")}.` });
  const sure = s.choices.some((c) => c.when === undefined && c.once !== true) || routes.some((r) => r.when === undefined);
  if (s.ending === undefined && ways > 0 && !sure)
    emit({ kind: "may-strand", screenId: s.id, message: `Every way out of ${s.id} is conditional, so all of them may be closed at once.` });
  duplicates(s, "lines", s.lines.map((l) => l.id), emit);
  duplicates(s, "ways on", [...s.choices, ...routes].map((w) => w.id), emit);
  if (s.timer === undefined) return;
  const id = s.timer.choiceId;
  const c = s.choices.find((x) => x.id === id);
  if (c === undefined) emit({ kind: "timer-choice-gated", screenId: s.id, at: id, message: `The timer on ${s.id} takes \`${id}\`, which is no choice of the screen.` });
  else if (c.when !== undefined || c.once === true)
    emit({ kind: "timer-choice-gated", screenId: s.id, at: id, message: `The timer on ${s.id} takes \`${id}\`, which may be closed when the time runs out.` });
}
