// A FILE INTO A GAME AS ONE REVISION (tiger games-making C2): a game.json edited by hand, or a backup copy, read through the
// game door and committed through the store as an `import` row (lib/games/store.ts importGame) - its own stamp replaced by
// a fresh one, removed screen ids retired, the owner's staging held, the before-image of what it changed kept beside the
// game (lib/games/history.ts), so the change can be read and reverted in the room like any other. Replaces patching
// game.json with a script. $0: nothing is drawn, no vendor or model is asked.
//
//   npx tsx pipeline/game-import.mts <slug> <file> [--json]
//
// The store: GAMES_STORE_DIR, else <cwd>/foundry-out/games. The file must name the game <slug>.
//
// Exit 0 imported (the row printed; "no change" when the file is the game as it is), 1 refused (the store's sentence),
// 2 usage or an unreadable file.
import { readFile } from "node:fs/promises";

import { revisionWords } from "../packages/domain/src/gameDiff.ts";
import { readRevisions } from "../lib/games/history.ts";
import { gameDir, importGame, isGameSlug } from "../lib/games/store.ts";

const USAGE = "usage: npx tsx pipeline/game-import.mts <slug> <file> [--json]";

const argv = process.argv.slice(2);
const json = argv.includes("--json");
const [slug, file, ...rest] = argv.filter((a) => a !== "--json");
if (slug === undefined || file === undefined || rest.length > 0 || !isGameSlug(slug)) {
  console.error(USAGE);
  process.exit(2);
}

let raw: unknown;
try {
  raw = JSON.parse(await readFile(file, "utf8"));
} catch (e) {
  console.error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(2);
}
const named = (raw as { slug?: unknown } | null)?.slug;
if (named !== slug) {
  console.error(`${file} names the game \`${String(named)}\`, not \`${slug}\``);
  process.exit(1);
}

const r = await importGame(raw, { by: { kind: "import", act: file.split(/[\\/]/).at(-1) ?? "file" } });
if (!r.ok) {
  console.error(`refused (${r.error.code}): ${r.error.message}`);
  process.exit(1);
}
const last = (await readRevisions(gameDir(slug))).at(-1);
const row = last !== undefined && last.at === r.value.game.updatedAt ? last : undefined;
const out = {
  slug,
  updatedAt: r.value.game.updatedAt,
  screens: r.value.game.screens.length,
  findings: r.value.findings.length,
  ...(row === undefined ? { revision: null, words: "no change" } : { revision: row.n, words: revisionWords(row) }),
  ...(r.value.back === undefined ? {} : { keptForOwner: r.value.back }),
};
if (json) console.log(JSON.stringify(out));
else console.log(`${slug} #${out.revision ?? "-"} ${out.words} · ${out.screens} screens · ${out.findings} findings · ${out.updatedAt}${r.value.back === undefined ? "" : ` · kept for the owner: ${r.value.back.join(", ")}`}`);
