/**
 * Three independent listens to a reference track, for the vocabulary a brief is written in.
 *
 *   npx tsx --env-file=.env.local pipeline/track-mirror/listen.mts <audio.mp3> <out.json> [--reads 3] [--yes]
 *
 * Dry unless given --yes: each read is a paid audio call, so by default it prints what it would send
 * and sends nothing. The reads go through lib/text's router as the `track-listen` turn (google alone,
 * the listener's pinned model), so each is a [text] line and a booked text spend. tsx, not bare node:
 * the engine's modules import each other without extensions.
 *
 * A listener's words are the only thing it is asked for. Its timeline drifts and it can invent order
 * (lib/music-clip/gemini.ts, suno-advisor's follow-up), so timing comes from analyze.py, and a claim
 * counts only when reads agree: agreement across independent reads is the trust figure on the page.
 *
 * It asks for no melody and no lyric transcript: a mirror brief carries neither.
 */
import { readFileSync, writeFileSync } from "node:fs";

// lib/text/providers/google.ts SUNO_LISTEN_MODEL, which the track-listen turn is pinned to; shown, not sent.
const MODEL = "gemini-3.8-flash";
const MAX_BYTES = 20_000_000;

const PROMPT = `You are a session producer writing a brief for another producer who cannot hear this recording.
Describe the recording itself. Do not guess who made it, and do not transcribe its lyrics or its melody.
Answer only with JSON of this shape:
{
  "genres": ["most specific first, up to 5"],
  "era_and_scene": "short phrase",
  "mood": ["up to 6 words"],
  "tempo_feel": "e.g. half-time, four-on-the-floor, rubato",
  "vocals": {"present": true, "kind": "gender/register/delivery, or none", "language": "or none", "treatment": "e.g. pitched, reverb, chopped, autotune"},
  "instruments": [{"name": "specific sound, e.g. detuned supersaw lead", "role": "lead|bass|pad|drums|fx|vocal", "prominence": 1}],
  "drums": "pattern and sound in one sentence",
  "bass": "sound and movement in one sentence",
  "production": ["mix and mastering character, up to 6 phrases"],
  "form": ["section names in order, no timings"],
  "energy_arc": "one sentence on how intensity moves over the track",
  "exclude": ["sounds a generator might wrongly add, up to 6"],
  "suno_tags": "a comma-separated style line under 200 characters"
}
prominence is 1 (barely there) to 5 (dominates). Name only what you actually hear.`;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : fallback;
}

async function main(): Promise<number> {
  const [audio, out] = process.argv.slice(2).filter((a) => !a.startsWith("--") && a !== arg("--reads", ""));
  if (!audio || !out) {
    console.error("usage: listen.mts <audio.mp3> <out.json> [--reads 3] [--yes]");
    return 2;
  }
  const bytes = readFileSync(audio);
  if (bytes.length > MAX_BYTES) {
    console.error(`${audio} is ${bytes.length} bytes, past the inline limit of ${MAX_BYTES}`);
    return 2;
  }
  const reads = Number(arg("--reads", "3"));
  // DRY IS THE DEFAULT: every read is a paid audio call, so without --yes this
  // prints what would go and sends nothing - and does not even load the engine.
  if (!process.argv.includes("--yes")) {
    console.log(`dry: ${reads} parallel reads of ${audio} (${bytes.length} bytes, audio/mpeg) as turn track-listen on ${MODEL}, ${PROMPT.length} prompt chars each.`);
    console.log(`dry: nothing sent, nothing written. Re-run with --yes to spend; the turns appear as [text] track-listen lines.`);
    return 0;
  }
  // Loaded only now: the router is the one door every model call goes through.
  const { reason } = await import("../../lib/text/router.ts");
  const answers = await Promise.all(
    Array.from({ length: reads }, async (_, read) => {
      try {
        const res = await reason({
          turn: "track-listen",
          prompt: PROMPT,
          audio: { mimeType: "audio/mpeg", bytes },
          temperature: 0.4,
        });
        const usage = { inputTokens: res.provenance.inputTokens, outputTokens: res.provenance.outputTokens };
        try {
          return { read, model: res.provenance.model, usage, answer: JSON.parse(res.text.replace(/^```(?:json)?\s*|\s*```$/g, "")) };
        } catch {
          return { read, model: res.provenance.model, usage, error: "unparsed", raw: res.text };
        }
      } catch (e) {
        return { read, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  writeFileSync(out, JSON.stringify({ model: MODEL, reads: answers }, null, 1));
  const failed = answers.filter((a) => "error" in a).length;
  console.log(`${reads - failed}/${reads} reads kept, written to ${out}`);
  for (const a of answers) if ("error" in a) console.error(`read ${a.read}: ${a.error}`);
  return failed === reads ? 1 : 0;
}

process.exit(await main());
