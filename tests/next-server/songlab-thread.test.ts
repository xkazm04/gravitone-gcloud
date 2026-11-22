// THE SONG LAB'S CONVERSATION (spark audio-compose-unify S3; app/(studio)/audio/_songlab/_port/director.ts
// threadOf / lastOf, and the ledger side's readThread over a temp kernel): the drawer draws EVERY say and turn of
// the newest session in the order they were said, each turn with its own ran, learned and proposals; a kept
// proposal reads kept and a dropped one stays in the transcript, answered; the direction no turn answers is the
// waiting one (and the inbox while nobody listens); the closed drawer shows the newest answer and what came after.

import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-songlab-thread-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { rmSync } from "node:fs";
import path from "node:path";

import type { LabSay, LabTurn } from "@gt/domain/audio.yue2.lab";
import type { Result } from "@gt/domain/errors";
import { openKernel } from "@gt/kernel/kernel";

import { lastOf, threadOf } from "../../app/(studio)/audio/_songlab/_port/director.ts";
import { readThread } from "../../app/(studio)/audio/_songlab/_port/ledger.ts";
import type { LabAnswerView, Unavailable } from "../../app/(studio)/audio/_songlab/_port/port.ts";
import { appendLabSay, appendLabTurn } from "../../lib/yue2/labRelay.ts";
import { dropProposal } from "../../lib/yue2/proposals.ts";

const OWNER = { kind: "operator", id: "owner" } as const;
const AGENT = { kind: "agent", id: "lab-agent" } as const;

const k = openKernel(path.join(ROOT, "kernel.sqlite"));
if (!k.ok) throw k.error;
const store = k.value.store;
afterAll(() => {
  k.value.close();
  rmSync(ROOT, { recursive: true, force: true });
});

function must<T>(r: Result<T>): T {
  if (!r.ok) throw r.error;
  return r.value;
}

const S = "lab-t1-20261123";
const say = (turnId: string, text: string, at: string): LabSay => ({ session: S, turnId, text, at });
const turn = (turnId: string, at: string, extra: Partial<LabTurn> = {}): LabTurn => ({ session: S, turnId, line: `line ${turnId}`, ran: [], learned: [], proposals: [], at, ...extra });
const RULE = { id: "p-rule", kind: "rule", label: "loopers out", why: "three takes loop", rule: { drawId: "000000000001", rules: [] } } as const;
const LAUNCH = { id: "p-launch", kind: "launch", label: "8 seeds", why: "a fresh field", launch: { style: "dream pop", lyrics: "[verse]\nhold", seeds: [1, 2, 3, 4, 5, 6, 7, 8], cot: "off", cfg: 1.5 } } as const;

describe("threadOf", () => {
  const t0 = turn("a-1", "2026-11-23T10:00:00.000Z", { ran: ["queue_pairs: booked 15 matches"], learned: ["meters: soft debuzz wins"], proposals: [RULE] });
  const s1 = say("u-1", "less chorus looping", "2026-11-23T10:01:00.000Z");
  const t1 = turn("a-2", "2026-11-23T10:02:00.000Z", { answers: "u-1", ran: ["a plain sentence"], proposals: [LAUNCH] });
  const s2 = say("u-2", "darker beat", "2026-11-23T10:03:00.000Z");

  it("draws every say and turn in the order said, each turn with its own ran, learned and proposals", () => {
    const v = threadOf({ presence: "listening", says: [s1, s2], turns: [t0, t1], decisions: { "p-rule": "kept", "p-launch": "dropped" } });
    expect(v.turns.map((t) => t.id)).toEqual(["a-1", "u-1", "a-2", "u-2"]);
    const [a1, , a2] = v.turns as [LabAnswerView, unknown, LabAnswerView];
    expect(a1.ran).toEqual([{ k: "queue_pairs", line: "booked 15 matches" }]);
    expect(a1.learned).toEqual([{ k: "meters", line: "soft debuzz wins" }]);
    expect(a2.ran).toEqual([{ k: "·", line: "a plain sentence" }]);
    expect(a2.learned).toEqual([]);
    expect(a1.proposals.map((p) => [p.id, p.turnId, p.state])).toEqual([["p-rule", "a-1", "kept"]]);
    // A dropped proposal stays in its turn, answered: the transcript is the history.
    expect(a2.proposals.map((p) => [p.id, p.state])).toEqual([["p-launch", "dropped"]]);
    expect(v.session).toBe(S);
  });

  it("names the newest unanswered direction waiting, and counts the inbox only while nobody listens", () => {
    expect(threadOf({ presence: "listening", says: [s1, s2], turns: [t0, t1], decisions: {} })).toMatchObject({ waiting: "u-2", inbox: 0 });
    expect(threadOf({ presence: "nobody", says: [s1, s2], turns: [t0], decisions: {} })).toMatchObject({ waiting: "u-2", inbox: 2 });
    expect(threadOf({ presence: "nobody", says: [s1], turns: [t0, t1], decisions: {} })).toMatchObject({ waiting: null, inbox: 0 });
  });

  it("the closed drawer: the newest answer and what was said after it", () => {
    const v = threadOf({ presence: "listening", says: [s1, s2], turns: [t0, t1], decisions: {} });
    expect(lastOf(v.turns).map((t) => t.id)).toEqual(["a-2", "u-2"]);
    expect(lastOf(threadOf({ presence: "listening", says: [s1, s2], turns: [], decisions: {} }).turns).map((t) => t.id)).toEqual(["u-2"]);
    expect(lastOf([])).toEqual([]);
  });
});

describe("readThread over the relay", () => {
  it("reads back what the MCP door files, a drop included, without a gap", () => {
    const a = must(appendLabSay(store, { session: "", text: "less chorus looping" }, OWNER));
    const first = must(appendLabTurn(store, { session: a.session, answers: a.turnId, line: "a rule, then", ran: ["takes: read 35"], proposals: [LAUNCH] }, AGENT)).turn;
    const b = must(appendLabSay(store, { session: a.session, text: "darker beat" }, OWNER));
    must(appendLabTurn(store, { session: a.session, answers: b.turnId, line: "new entrants", learned: ["meters: no meter hears darkness"] }, AGENT));
    must(dropProposal(store, { turnId: first.turnId, proposalId: LAUNCH.id }, OWNER));
    const gaps: Unavailable[] = [];
    const v = readThread(store, "listening", gaps);
    expect(gaps).toEqual([]);
    expect(v.session).toBe(a.session);
    expect(v.turns.map((t) => [t.from, t.text])).toEqual([
      ["user", "less chorus looping"],
      ["agent", "a rule, then"],
      ["user", "darker beat"],
      ["agent", "new entrants"],
    ]);
    const answers = v.turns.filter((t): t is LabAnswerView => t.from === "agent");
    expect(answers[0]?.ran).toEqual([{ k: "takes", line: "read 35" }]);
    expect(answers[0]?.proposals.map((p) => p.state)).toEqual(["dropped"]);
    expect(answers[1]?.learned).toEqual([{ k: "meters", line: "no meter hears darkness" }]);
    expect(v.waiting).toBeNull();
  });
});
