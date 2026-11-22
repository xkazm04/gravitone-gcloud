// THE WAYS INTO A SONG (spark audio-compose-unify, owner 2026-11-22: "action cards with example starts, so user
// knows recommended capabilities"). Four starts that exist in the code today: words to the studio agent, a cover
// of a reference song, a hunt across variations, a take brought from suno.com. Each line names the work.
import { startHref } from "../url.ts";

export const DESCRIBE_EXAMPLES = [
  "A 90s house loop with a warm Rhodes and a rolling bassline",
  "Lo-fi hip hop for late study, vinyl crackle, 80 BPM",
  "An orchestral trailer cue that builds to a full choir",
  "A synthwave night drive with gated drums and no vocals",
] as const;

export type StartId = "describe" | "cover" | "hunt" | "suno";

export const STARTS: readonly { readonly id: StartId; readonly name: string; readonly from: string; readonly out: string; readonly href?: string; readonly act?: string }[] = [
  { id: "describe", name: "Describe it", from: "a sentence", out: "a track with its parts, from the studio agent" },
  { id: "cover", name: "Cover a track", from: "a file or a YouTube link", out: "five YuE2 covers, judged by ear", href: startHref("cover"), act: "Choose a song" },
  { id: "hunt", name: "Hunt variations", from: "one idea", out: "a map of priced variations, one crowned", href: startHref("hunt"), act: "Draft a map" },
  { id: "suno", name: "Bring a Suno take", from: "an mp3 from suno.com", out: "a measured take, ready to master" },
];

/** The shared tail every start enters (decision W1/W2: Make -> Master -> Package -> Release). */
export const TAIL = ["Make", "Master", "Package", "Release"] as const;
