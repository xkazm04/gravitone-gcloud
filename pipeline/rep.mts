// THE REPERTORY CLI - one sketch as data, played by a standing kit, shot, mixed, gated (spark robot-repertory).
//
//   npx tsx pipeline/rep.mts <verb> [args] [--json]
//
//   status                      the kit's counts, each sketch and its state, image turns used against the cap
//   lint <sketch>               every id the sketch names that the kit does not hold; exit 1 when any
//   shoot <sketch> [--stills 0,90,179] [--no-captions] [--cpu]
//                               the stage page draws the sketch: a SILENT animatic.mp4, or PNG stills
//   tones <sketch>              the tone speech alone, as takes/tones.wav
//   takes <sketch>              the sound proof, four ways: takes/<take>.mp4
//   mix <sketch> [--tones]      bed + hits (and tone speech, when asked) onto the animatic: short.mp4
//   gate <sketch> [--file f]    every gate on the encoded file: gates.json; exit 1 when one fails
//   key <in.png> <out.png> [--key #ff00ff]   a card on the key colour, keyed and trimmed (magenta for green parts)
//   draw <cast> <pose> --state "<what the figure is doing>" [--skin s] [--style "<look>"] [--sketch id]
//                               one image turn on the flat-rate seat, counted in ledger/image-turns.jsonl
//   sheet <cast> [--skin s]     the cast member's model sheet, the reference every later card attaches
//   plate <set> [--skin s]      a set's back plate from kit/sets/<set>/chart.md, 1080x1920
//   shelf list | shelf add <id> <file> --kind bed|hit --source <url|made here> --licence "<line>"
//   desk                        desk/desk.json drawn as desk/reel.html
//
// Exit 0 ok, 1 refused or failed (one line), 2 usage.
//
// SPEND: none. No store, no vendor priced by the call: `draw` uses the operator's flat-rate image seat and
// counts every turn; nothing here uploads or publishes. REP_ROOT moves the whole world (tests set it).

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { readTurns, drawCard, drawPlate, drawSheet, TURN_CAP_DEFAULT } from "../lib/rep/draw.ts";
import { runGates } from "../lib/rep/gates/index.ts";
import { keyCard } from "../lib/rep/key.ts";
import { lintSketch, readKit, readSketch } from "../lib/rep/kit.ts";
import { sketchDir, takesDir } from "../lib/rep/paths.ts";
import { addSound, readShelf } from "../lib/rep/shelf.ts";
import { toneSpeech } from "../lib/rep/tones.ts";
import { RepError, SHELF_KINDS, type ShelfKind } from "../lib/rep/types.ts";
import { buildDesk } from "./rep/desk.mts";
import { shootSketch, shootStills } from "./rep/shoot.mts";
import { mixSketch, soundTakes } from "./rep/takes.mts";

const argv = process.argv.slice(2);
const json = argv.includes("--json");
const flag = (name: string): boolean => argv.includes(`--${name}`);
const opt = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  const v = i === -1 ? undefined : argv[i + 1];
  return v === undefined || v.startsWith("--") ? undefined : v;
};
const VALUE_FLAGS = new Set(["stills", "file", "state", "skin", "style", "sketch", "kind", "source", "licence", "key"]);
const positional = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1]!.startsWith("--") && VALUE_FLAGS.has(argv[i - 1]!.slice(2))));

class Usage extends Error {}
const need = (x: string | undefined, what: string): string => {
  if (x === undefined || x === "") throw new Usage(`${what} is missing.`);
  return x;
};
const say = (doc: unknown, line: string): void => {
  process.stdout.write(json ? `${JSON.stringify(doc)}\n` : `${line}\n`);
};

async function main(): Promise<number> {
  const [verb, a, b, c] = positional;
  switch (verb) {
    case "status": {
      const kit = await readKit();
      const turns = await readTurns();
      const cap = Number(process.env["REP_TURN_CAP"] ?? TURN_CAP_DEFAULT);
      const doc = { cast: kit.cast.length, sets: kit.sets.length, skins: kit.skins.length, beds: kit.beds.length, hits: kit.hits.length, turns: turns.length, cap };
      say(doc, `kit: ${doc.cast} cast, ${doc.sets} sets, ${doc.skins} skins, ${doc.beds} beds, ${doc.hits} hits - image turns ${doc.turns} of ${cap}`);
      return 0;
    }
    case "lint": {
      const problems = lintSketch(await readSketch(need(a, "the sketch id")), await readKit());
      say({ problems }, problems.length === 0 ? "clean" : problems.join("\n"));
      return problems.length === 0 ? 0 : 1;
    }
    case "shoot": {
      const sketch = need(a, "the sketch id");
      const captions = !flag("no-captions");
      const prefer = flag("cpu") ? "cpu" : "gpu";
      const stills = opt("stills");
      if (stills !== undefined) {
        const frames = stills.split(",").map((s) => Number(s.trim()));
        if (frames.some((f) => !Number.isInteger(f) || f < 0)) throw new Usage("--stills takes whole frame numbers: 0,90,179.");
        const files = await shootStills({ sketch, frames, outDir: path.join(sketchDir(sketch), "stills"), captions, prefer });
        say({ files }, files.join("\n"));
        return 0;
      }
      const r = await shootSketch({ sketch, captions, prefer });
      say(r, `${r.out} - ${r.frames} frames, ${r.msPerFrame} ms a frame, ${r.renderer}`);
      return 0;
    }
    case "tones": {
      const sketch = need(a, "the sketch id");
      const out = path.join(takesDir(sketch), "tones.wav");
      await writeFile(out, toneSpeech(await readSketch(sketch), await readKit()));
      say({ out }, out);
      return 0;
    }
    case "takes": {
      const takes = await soundTakes(need(a, "the sketch id"));
      say(takes, Object.values(takes).join("\n"));
      return 0;
    }
    case "mix": {
      const out = await mixSketch(need(a, "the sketch id"), { tones: flag("tones") });
      say({ out }, out);
      return 0;
    }
    case "gate": {
      const report = await runGates(need(a, "the sketch id"), opt("file"));
      say(report, report.results.map((r) => `${r.status.padEnd(10)} ${r.gate.padEnd(9)} ${r.detail}`).join("\n"));
      return report.results.some((r) => r.status === "fail") ? 1 : 0;
    }
    case "key": {
      const out = need(b, "the output png");
      const k = await keyCard(await readFile(need(a, "the input png")), opt("key") !== undefined ? { key: opt("key")! } : {});
      await writeFile(out, k.png);
      say({ out, width: k.width, height: k.height }, `${out} - ${k.width}x${k.height}`);
      return 0;
    }
    case "draw": {
      const r = await drawCard({
        cast: need(a, "the cast id"),
        pose: need(b, "the pose id"),
        skin: opt("skin") ?? "house",
        state: need(opt("state"), "--state"),
        ...(opt("style") !== undefined ? { style: opt("style")! } : {}),
        ...(opt("sketch") !== undefined ? { sketch: opt("sketch")! } : {}),
      });
      say(r, r.file);
      return 0;
    }
    case "sheet": {
      const r = await drawSheet({ cast: need(a, "the cast id"), skin: opt("skin") ?? "house", ...(opt("style") !== undefined ? { style: opt("style")! } : {}) });
      say(r, r.file);
      return 0;
    }
    case "plate": {
      const r = await drawPlate({ set: need(a, "the set id"), skin: opt("skin") ?? "house", ...(opt("style") !== undefined ? { style: opt("style")! } : {}) });
      say(r, r.file);
      return 0;
    }
    case "shelf": {
      if (a === "list") {
        const shelf = await readShelf();
        say({ shelf }, shelf.map((s) => `${s.kind.padEnd(4)} ${s.id.padEnd(24)} ${s.lufs.toFixed(1)} LUFS  ${s.seconds.toFixed(2)} s  ${s.licence}`).join("\n"));
        return 0;
      }
      if (a === "add") {
        const kind = need(opt("kind"), "--kind");
        if (!(SHELF_KINDS as readonly string[]).includes(kind)) throw new Usage(`--kind is one of ${SHELF_KINDS.join(", ")}.`);
        const e = await addSound({ id: need(b, "the sound id"), from: need(c, "the file"), kind: kind as ShelfKind, source: need(opt("source"), "--source"), licence: need(opt("licence"), "--licence") });
        say(e, `${e.id} - ${e.lufs.toFixed(1)} LUFS, ${e.seconds.toFixed(2)} s`);
        return 0;
      }
      throw new Usage("shelf list | shelf add <id> <file> --kind --source --licence");
    }
    case "desk": {
      const out = await buildDesk();
      say({ out }, out);
      return 0;
    }
    default:
      throw new Usage("verbs: status, lint, shoot, tones, takes, mix, gate, key, draw, sheet, plate, shelf, desk");
  }
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    if (e instanceof Usage) {
      process.stderr.write(`${e.message}\n`);
      process.exit(2);
    }
    process.stderr.write(`${e instanceof RepError ? e.message : e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
    process.exit(1);
  },
);
