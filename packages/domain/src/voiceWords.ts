// THE WORDS OF AN AUDITION (spark game-engine WP-V): what a line holds besides its words (audio tags), whether it comes
// from a script, and whether a voice description names someone. Pure, and kept apart from ./voiceSlate.ts, the door
// that refuses with them.

const TAG = /\[[^\][\n]{1,60}\]/g;

/** A line's words with its audio tags taken out: "[dryly] He was punctual." reads "He was punctual." */
export const untagged = (text: string): string => text.replace(TAG, " ").replace(/\s+/g, " ").trim();
export const hasTag = (text: string): boolean => new RegExp(TAG.source).test(text);
/** A bracket that is no tag would be read aloud. */
export const hasStrayBracket = (text: string): boolean => /[[\]]/.test(text.replace(TAG, ""));

/** Characters as the vendor counts them: code points, tags included. */
export const charsOf = (text: string): number => [...text.trim()].length;

const bare = (s: string): string => s.toLowerCase().normalize("NFKC").replace(/['\u2018\u2019]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The first sentence of `text` the script does not hold, by its words; undefined when it holds them all. */
export function strangerTo(script: string, text: string): string | undefined {
  const held = ` ${bare(untagged(script))} `;
  return untagged(text)
    .split(/(?<=[.!?\u2026])\s+/)
    .find((s) => bare(s) !== "" && !held.includes(` ${bare(s)} `));
}

/** An axis as a kind of voice: its words without the filler, in any order. "Older voice" and "older" are one kind. */
export function axisKind(axis: string): string {
  const filler = new Set(["a", "an", "the", "and", "more", "much", "very", "voice", "voices", "of", "in", "with"]);
  return [...new Set(bare(axis).split(" ").filter((w) => w !== "" && !filler.has(w)))].sort().join(" ");
}

// A NAME IN A DESCRIPTION. Designers refuse or ignore names, and a description that leans on one is a brief for an
// imitation (registry voice-description-composition). No list of people could be complete, so this reads the other way:
// inside a sentence an English description has a capital only on a place, a people or an accent, and any other
// capitalised word is taken for a name. A place missing from the list is refused too; the answer names the word, and
// the writer says what is heard instead. A name in small letters passes here and is the vendor's to refuse.
const PLACES = new Set(
  (
    "africa african america american appalachian arab asia asian atlantic australia austin bavaria belfast berlin birmingham boston bristol britain brooklyn brummie california " +
    "cape caribbean catalan celtic chicago cockney cork cornwall coast creole czech deep delhi devon dublin dutch east eastern edinburgh england estuary europe european flemish france french " +
    "gaelic geordie german germany glasgow greek gulf highland highlands hindi home counties india ireland island islands israel italy jamaica kansas kent kenya korean lagos lancashire latin " +
    "leeds liverpool london louisiana malay manchester maori mexico mid midlands midwest midwestern minnesota montana moscow mumbai nashville new newcastle nordic norse north northern ontario orleans oxford " +
    "pacific pakistan paris philadelphia pronunciation punjabi quebec received rome scot scots scotland scouse slavic somerset south southern spain standard swiss swahili sydney tennessee texan texas thai " +
    "toronto town transatlantic tyneside ulster urdu wales welsh west western yiddish york yorker zealand"
  ).split(" "),
);
/** A people or a tongue by its ending: Norwegian, Polish, Japanese, Yorkshire. */
const PEOPLE = /(?:ish|ese|[a-z]{3}ian|shire|landic)$/;
const ACRONYM = /^[A-Z]{2,4}$/;

/** The first word of a voice description that reads as someone's name; undefined when none does. */
export function namedIn(description: string): string | undefined {
  for (const sentence of description.split(/(?<=[.!?])\s+|\n+/)) {
    const words = sentence.split(/[\s/,()"\u2013\u2014-]+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}\u2019']+$/gu, "").replace(/['\u2019]s$/, "")).filter((w) => w !== "");
    for (const [i, w] of words.entries()) {
      if (i === 0 || !/^\p{Lu}/u.test(w) || w === "I" || w === "A" || ACRONYM.test(w)) continue;
      const low = w.toLowerCase();
      if (!PLACES.has(low) && !PEOPLE.test(low)) return w;
    }
    // A sentence may open on the name itself; what gives it away is being compared to.
    const like = /\b(?:sounds?|imitat\w+|impersonat\w+|impression|style|voice|reminiscent|similar)\s+(?:like|of|to)\s+(?:the\s+)?(?:actor|actress|singer|narrator|character|presenter|celebrity)\b/i.exec(sentence);
    if (like !== null) return like[0];
  }
  return undefined;
}
