import type { Prefs } from "@gt/domain/gameSave";

// THE PREFERENCES AS STEPS (spark game-engine WP-B2), pure: each one is a name and the few words or levels it can be, so a
// shell draws it as type, as a level or as marks, and a pad moves it one step at a time.

export type PrefRow = { readonly id: string; readonly name: string; readonly steps: readonly string[]; readonly at: number };
type Row = { readonly id: string; readonly name: string; readonly steps: readonly string[]; readonly read: (p: Prefs) => number; readonly write: (p: Prefs, at: number) => Prefs };

/** Over numbers the nearest step is where it stands: a save from elsewhere may hold a value between two. */
function nearest<V>(of: readonly V[], v: V): number {
  const exact = of.indexOf(v);
  if (exact >= 0 || typeof v !== "number") return Math.max(0, exact);
  let best = 0;
  of.forEach((x, i) => {
    if (typeof x === "number" && Math.abs(x - v) < Math.abs(Number(of[best]) - v)) best = i;
  });
  return best;
}

function words<V>(id: string, name: string, of: readonly (readonly [string, V])[], read: (p: Prefs) => V, write: (p: Prefs, v: V) => Prefs): Row {
  const values = of.map(([, v]) => v);
  return {
    id,
    name,
    steps: of.map(([w]) => w),
    read: (p) => nearest(values, read(p)),
    write: (p, at) => {
      const v = of[at];
      return v === undefined ? p : write(p, v[1]);
    },
  };
}

const LEVELS = Array.from({ length: 11 }, (_, i) => String(i));
const volume = (id: keyof Prefs["volumes"], name: string): Row => ({
  id,
  name,
  steps: LEVELS,
  read: (p) => Math.round(p.volumes[id] * 10),
  write: (p, at) => ({ ...p, volumes: { ...p.volumes, [id]: at / 10 } }),
});

const ROWS: readonly Row[] = [
  volume("main", "Sound"),
  volume("music", "Music"),
  volume("voice", "Voices"),
  volume("sfx", "Effects"),
  words("duck", "Music under voices", [["Full", false], ["Low", true]], (p) => p.duck, (p, duck) => ({ ...p, duck })),
  words("textSpeed", "Text speed", [["Slow", 25], ["Steady", 45], ["Quick", 90], ["At once", 0]], (p) => p.textSpeed, (p, textSpeed) => ({ ...p, textSpeed })),
  words("textSize", "Text size", [["Small", 0.85], ["Normal", 1], ["Large", 1.25], ["Huge", 1.5]], (p) => p.textSize, (p, textSize) => ({ ...p, textSize })),
  words<Prefs["contrast"]>("contrast", "Contrast", [["Normal", "normal"], ["High", "high"]], (p) => p.contrast, (p, contrast) => ({ ...p, contrast })),
  words("auto", "Auto-play", [["Off", 0], ["Slow", 0.7], ["Steady", 1], ["Quick", 1.5]], (p) => (p.auto ? p.autoSpeed : 0), (p, v) => (v === 0 ? { ...p, auto: false } : { ...p, auto: true, autoSpeed: v })),
  words("skipUnseen", "Skip", [["Read text", false], ["All text", true]], (p) => p.skipUnseen, (p, skipUnseen) => ({ ...p, skipUnseen })),
  words("noTimeLimit", "Timed choices", [["Off", true], ["On", false]], (p) => p.noTimeLimit, (p, noTimeLimit) => ({ ...p, noTimeLimit })),
  words<Prefs["motion"]>("motion", "Motion", [["Still", "reduced"], ["System", "system"], ["Full", "full"]], (p) => p.motion, (p, motion) => ({ ...p, motion })),
];

export const prefRows = (p: Prefs): readonly PrefRow[] => ROWS.map((r) => ({ id: r.id, name: r.name, steps: r.steps, at: r.read(p) }));

/** The preferences with one moved to a step it has; the same object when it has no such step. */
export function withPref(p: Prefs, id: string, at: number): Prefs {
  const r = ROWS.find((x) => x.id === id);
  return r === undefined || at < 0 || at >= r.steps.length ? p : r.write(p, at);
}
