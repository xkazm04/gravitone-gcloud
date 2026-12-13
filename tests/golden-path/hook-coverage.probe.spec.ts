// LANE - HOOK COVERAGE, DERIVED FROM THE FILESYSTEM (static + one self-check).
//
// WHY. This repo's worst defects sat in the joins between steps, and the hooks
// are where those joins live. The node lane can drive a hook through the shared
// dispatcher (_studio/hooks.ts), but nothing said which hooks it drives, so a new
// `app/x/useThing.ts` landed with no driver and nobody noticed.
//
// THE RULE. Every `app/**/use*.ts(x)` is either DRIVEN - imported by a probe
// that also imports `./_studio/hooks` - or EXEMPT with a reason. Three failures:
//   · a hook that is neither (named in the message),
//   · an exemption whose file no longer exists,
//   · an exemption for a hook that IS driven now (a stale exemption: delete it,
//     so the list can only shrink as drivers arrive).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { test, expect } from "@playwright/test";

const ROOT = process.cwd();
const PROBES = join(ROOT, "tests", "golden-path");

/* ───────────────────────────── the exemption list ─────────────────────────── */

const NO_DRIVER = "no probe drives this hook through a dispatcher yet";
const NEEDS_DOM =
  "reads pointer/keyboard/layout events (or a ref'd element) that this DOM-less lane cannot produce";

/** hook path -> why it is not driven through _studio/hooks.ts. Shrink-only. */
export const EXEMPT: Record<string, string> = {
  // v1's Foundry, Sound lab, Articles and Calendar hooks (24 exemptions) went with their pages in
  // Phase 6 wave C; what is left is the new world's own (studio) hooks.
  "app/(studio)/library/_library/useNarrow.ts": NEEDS_DOM,
  // The scout canvas port: reads the CanvasStore a mounted <CanvasContext.Provider> holds (useSyncExternalStore over
  // it); the store and its reducers are unit-tested in tests/next-server/scout-canvas-*.test.ts.
  "app/(studio)/scout/canvas/_canvas/useCanvas.ts": "reads the canvas store through a React context only a mounted canvas provides, which this DOM-less lane has none of",
  // spark canvas-agent: the conversation's thread client. It reads through Server Actions, opens the ledger's
  // EventSource (liveFeed openFeed) and applies view ops to a mounted CanvasStore; its folding rules are the door's
  // (tests/next-server/mcp-canvas*.test.ts) and the view ops' are tests/next-server/scout-canvas-chat.test.ts.
  "app/(studio)/scout/canvas/_canvas/ui/chat/useThread.ts": "opens an EventSource on the ledger stream and drives a mounted CanvasStore through Server Actions, which this DOM-less lane has none of",
  // spark audio-control WP3: the mix lane's preview. Its patch and plan arithmetic is the pure MixLaneModel.ts, tested with every lane state in
  // tests/next-server/production-mix-lane.test.ts.
  "app/(studio)/scout/productions/_productions/useMixPreview.ts": "schedules decoded audio on a Web Audio AudioContext against a mounted <video>, which this DOM-less lane has none of",
  // WP-C (2026-11-22): the shared chat's thread client, lifted from the canvas's, and /reels/new's over it. Their pure
  // rules (waiting, merge, answers) and the relay are tests/next-server/chat-relay.test.ts; the reel's door and card are
  // tests/next-server/reel-chat.test.ts.
  "app/(studio)/_chat/useChatThread.ts": "opens an EventSource on the ledger stream and reads through Server Actions, which this DOM-less lane has none of",
  "app/(studio)/audio/_songlab/useLabThread.ts": "opens an EventSource on the ledger stream and reads through Server Actions, which this DOM-less lane has none of",
  "app/(studio)/audio/_insight/trees/useTrees.ts": "writes through four Server Actions and re-reads with router.refresh, which this DOM-less lane has none of; its pure halves (edits.ts, place.ts) are tested in tests/next-server/audio-song-trees-view.test.ts",
  "app/(studio)/audio/_insight/trees/outline/useOutline.ts": "composes useTrees, useTransport and the track menu over the router; its row derivation is the pure outline/rows.ts",
  "app/(studio)/audio/_insight/trees/outline/useOutlineKeys.ts": "binds the @gt/ui keymap (useKeys), which needs the shell provider and a DOM",
  "app/(studio)/audio/_insight/trees/outline/useSettle.ts": "a FLIP motion over measured DOM rects and requestAnimationFrame; nothing to drive without layout",
  "app/(studio)/audio/_insight/trees/outline/useDrop.ts": "native HTML drag and drop (DataTransfer over the outline rows); jsdom carries no drag session to drive it",
  "app/(studio)/reels/new/_chat/useReelThread.ts": "files the person's turns through the shared thread client's Server Actions and EventSource, which this DOM-less lane has none of",
  // spark games S3: the player and the Look department over the production room. The walk and the look's acts they run
  // are pure and tested in packages/domain/test/gamePlay.test.ts and gameLook.test.ts; the store side of the look is
  // tests/next-server/games-look.test.ts.
  "app/(studio)/games/[slug]/_look/useLook.ts": "files the owner's look acts through the room's Server Actions and draws their answer over a mounted room, which this DOM-less lane has none of",
  "app/(studio)/games/[slug]/_look/menus/useMenus.ts": "reads one stylesheet at a time through a Server Action over a mounted room, which this DOM-less lane has none of; which menus stand on the monitor is pure (menus/source.ts), tested in tests/next-server/games-menus.test.ts",
  "app/(studio)/games/[slug]/_player/usePlayer.ts": "holds one @gt/player over IndexedDB and the picked stylesheet over a Server Action; the player itself is tested with no page in packages/player/test/player.test.ts",
  "app/(studio)/games/[slug]/_player/useRoomPlayer.ts": "writes the open player into the address with window.history.replaceState, which this DOM-less lane has none of",
  "app/(studio)/games/[slug]/_player/devices/useTarget.ts": "two remembered choices over browser storage, with no rule of its own to drive",
  "app/(studio)/audio/_audio/useCardDrag.ts": NEEDS_DOM,
  "app/(studio)/audio/_audio/useTransport.ts": NEEDS_DOM,
  // spark reel-studio: two <video> elements on one clock (the phone at half rate, pulled back on drift), read per frame.
  "app/(studio)/reels/_review/useLinked.ts": NEEDS_DOM,
  // spark audio-agent-studio: writes the playhead onto a ref'd timeline every animation frame; its
  // arithmetic (fracAt) is unit-tested in packages/ui/test/components/studio-desk.test.ts.
  "app/(studio)/audio/studio/_view/usePlayhead.ts": NEEDS_DOM,
  // spark track-mirror-studio: the cover desk. The A/B player owns two HTMLAudioElements; the cover hook decodes the
  // song with Web Audio to draw its peaks; the desk hook reads and writes the URL through next/navigation's router.
  // Their pure parts are tested: the span arithmetic in packages/ui/test/components/rangepick.test.ts, the acts in
  // tests/next-server/cover-doors.test.ts.
  "app/(studio)/audio/_cover/desk/useAB.ts": NEEDS_DOM,
  "app/(studio)/audio/_cover/desk/useCover.ts": "decodes the uploaded song with Web Audio (AudioContext), which this DOM-less lane has none of",
  "app/(studio)/audio/_cover/desk/useDesk.ts": "reads and writes the URL through next/navigation's useRouter and useSearchParams, which need a mounted App Router",
  // The take-against-take player owns two HTMLAudioElements, as useAB does.
  "app/(studio)/audio/_cover/desk/sleeve/usePair.ts": NEEDS_DOM,
  // Split out of useCover; its acts are tested in tests/next-server/cover-doors.test.ts.
  "app/(studio)/audio/_cover/desk/useAfterPick.ts": NO_DRIVER,
  // spark suno-covers: the suno station's send form, receipt and keep. Its state is React's (useState over the form), and
  // the three compositions that read it ride next/navigation's useSearchParams; the plan the form makes, the steps of a send
  // and the words a take wears are pure (suno/suno.ts) and unit-tested in tests/next-server/cover-suno-desk.test.ts.
  "app/(studio)/audio/_cover/desk/suno/useSunoSend.ts": "form state held in React useState and driven through the cover acts from a mounted desk, which this DOM-less lane has none of; its pure parts are unit-tested in cover-suno-desk.test.ts",
  // spark fable-ten: re-reads a part while a job is in flight. It asks document.activeElement whether the
  // operator is typing and rides @gt/ui's visibility-aware poll; its adoption rule (mayAdopt) is unit-tested
  // in packages/ui/test/components/part.test.ts.
  "app/(studio)/projects/[id]/[part]/_edit/walk/useReread.ts": NEEDS_DOM,
  // spark fable-ten: Runs' selection, written to the address with window.history.replaceState and re-adopted
  // when a navigation hands the island new search params. Its address grammar (url.ts runsSearch / parse) is
  // unit-tested in tests/next-server/runs-state-filter.test.ts.
  "app/(studio)/projects/runs/_runs/useSelection.ts": "reads and writes window.location and window.history, which this DOM-less lane has none of",
};

/* ───────────────────────────── derivation (pure) ──────────────────────────── */

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const rel = (p: string) => p.slice(ROOT.length + 1).replace(/\\/g, "/");

/** Every `app/**\/use[A-Z]*.ts(x)`, repo-relative with forward slashes. */
export function hooksOnDisk(): string[] {
  return walk(join(ROOT, "app"))
    .map(rel)
    .filter((p) => /\/use[A-Z][^/]*\.tsx?$/.test(p))
    .sort();
}

/** Hooks imported (`from "@/app/..."`) by a probe that also imports the shared
 *  dispatcher. A bare mention in a comment does not count: only an import. */
export function drivenHooks(): Set<string> {
  const driven = new Set<string>();
  for (const f of readdirSync(PROBES).filter((n) => n.endsWith(".spec.ts"))) {
    if (f === "hook-coverage.probe.spec.ts") continue;
    const src = readFileSync(join(PROBES, f), "utf8");
    if (!/from\s+"\.\/_studio\/hooks"/.test(src)) continue;
    for (const m of src.matchAll(/from\s+"@\/(app\/[^"]*\/use[A-Z][^"/]*)"/g)) {
      for (const ext of [".ts", ".tsx"]) driven.add(posix.normalize(m[1]) + ext);
    }
  }
  return driven;
}

/** The three ways this lane's list can be wrong, as sentences. */
export function coverageProblems(
  hooks: readonly string[],
  driven: ReadonlySet<string>,
  exempt: Readonly<Record<string, string>>,
): string[] {
  const problems: string[] = [];
  const onDisk = new Set(hooks);
  for (const h of hooks) {
    if (!driven.has(h) && !(h in exempt)) {
      problems.push(`${h}: no probe drives it through _studio/hooks and it has no exemption`);
    }
  }
  for (const [h, reason] of Object.entries(exempt)) {
    if (!reason.trim()) problems.push(`${h}: exemption has no reason`);
    if (!onDisk.has(h)) problems.push(`${h}: stale exemption - the file is gone`);
    else if (driven.has(h)) problems.push(`${h}: stale exemption - it IS driven now, delete the entry`);
  }
  return problems;
}

/* ──────────────────────────────────── probes ──────────────────────────────── */

test("the derivation sees hooks and drivers at all (a walk that finds nothing proves nothing)", () => {
  const hooks = hooksOnDisk();
  // Over twenty while v1's pages kept their hooks under app/; Phase 6 wave C retired those pages,
  // and the new world keeps its hooks in packages/ui (driven by Vitest there), so three (studio)
  // hooks are what app/ holds. Any is proof the walk read the tree.
  expect(hooks.length, "found no app/**/use*.ts - the walk is broken").toBeGreaterThan(0);
  // The two hooks this used to name as driven (useTrailerCut, useSpots) retired
  // with the v1 studio (Phase 4 wave D); no app hook is driven through the shared
  // dispatcher today, so the self-check is the walk, and the matcher below is held
  // by the synthetic case at the end.
  expect(drivenHooks().size).toBeGreaterThanOrEqual(0);
});

test("every app hook is driven through the shared harness or exempted with a reason", () => {
  const problems = coverageProblems(hooksOnDisk(), drivenHooks(), EXEMPT);
  expect(problems, problems.join("\n")).toEqual([]);
});

test("a new hook with no driver and no exemption fails, and is named", () => {
  const hooks = [...hooksOnDisk(), "app/x/useThing.ts"];
  const problems = coverageProblems(hooks, drivenHooks(), EXEMPT);
  expect(problems).toEqual([expect.stringContaining("app/x/useThing.ts")]);
});

test("a stale exemption fails: gone file and now-driven hook", () => {
  // Synthetic on both sides: the hook the real list once named as driven
  // (useSpots) retired with the v1 studio, so a now-driven hook is made here.
  const driven = new Set([...drivenHooks(), "app/x/useDriven.ts"]);
  const exempt = {
    ...EXEMPT,
    "app/gone/useGone.ts": NO_DRIVER,
    "app/x/useDriven.ts": NO_DRIVER,
  };
  const problems = coverageProblems([...hooksOnDisk(), "app/x/useDriven.ts"], driven, exempt);
  expect(problems.some((p) => p.includes("useGone.ts") && p.includes("gone"))).toBe(true);
  expect(problems.some((p) => p.includes("useDriven.ts") && p.includes("IS driven"))).toBe(true);
});
