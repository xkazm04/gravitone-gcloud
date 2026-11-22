// LANE — A RETRIEVAL RUN THAT SAYS NOTHING IS A FAILURE, NOT AN ANSWER.
//
// The stream is hand-written, in the CLI's stream-json shape. Three silences:
// a login prompt, a rate-limit notice, an empty success envelope - and a run
// with no result event at all. Each must be a typed CliError; the raw stream's
// tail travels in `detail` only, never in the message.
import { test, expect } from "@playwright/test";

import { CliError } from "@/lib/claudeCli";
import { cliTextError } from "@/lib/text/providers/claudeCli";
import { parseRetrieveStream, RetrieveRunFailed, STREAM_TAIL_CHARS } from "@/lib/text/providers/claudeCliRetrieve";

const INIT = { type: "system", subtype: "init", tools: ["WebSearch", "WebFetch"] };
const lines = (...events: Record<string, unknown>[]) => events.map((e) => JSON.stringify(e)).join("\n");
const caught = (text: string): RetrieveRunFailed => {
  try {
    parseRetrieveStream(text);
  } catch (e) {
    expect(e).toBeInstanceOf(CliError);
    return e as RetrieveRunFailed;
  }
  throw new Error("the run was accepted as an answer");
};

test("retrieve silence: a login prompt is a logged-out seat, not a failed run", () => {
  const e = caught(lines(INIT, { type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" }));
  console.log(`[retrieve-silent] login -> kind=${e.kind}`);
  expect(e.kind).toBe("not-logged-in");
  expect(cliTextError(e, "claude-cli-retrieve").kind).toBe("not-logged-in");
});

test("retrieve silence: a rate-limit notice fails with the notice, billed", () => {
  const e = caught(
    lines(INIT, { type: "result", subtype: "success", is_error: true, result: "5-hour limit reached - resets 9pm", total_cost_usd: 0.31 }),
  );
  expect(e.kind).toBe("failed");
  expect(e.message).toBe("5-hour limit reached - resets 9pm");
  expect(e.costUsd).toBe(0.31);
});

test("retrieve silence: an empty or whitespace-only success result is a failure, not an answer", () => {
  for (const result of ["", "  \n\t ", undefined, null]) {
    const e = caught(lines(INIT, { type: "result", subtype: "success", is_error: false, result, total_cost_usd: 0.4 }));
    expect(e.kind).toBe("failed");
    expect(e.message).toMatch(/without an answer/);
    // The seat did the work; the failure still carries its bill.
    expect(e.costUsd).toBe(0.4);
  }
});

test("retrieve silence: no result event keeps a bounded stream tail in detail, never in the message", () => {
  const secret = "PAGE-BODY-SENTINEL";
  const filler = Array.from({ length: 200 }, (_, i) => JSON.stringify({ type: "user", note: `${secret} ${i}` })).join("\n");
  const e = caught(`${lines(INIT)}\n${filler}`);
  expect(e.message).toBe("The retrieval run ended without a result event.");
  expect(e.streamTail).toBeDefined();
  expect(e.streamTail!.length).toBeLessThanOrEqual(STREAM_TAIL_CHARS);
  expect(e.streamTail).toContain(secret);
  expect(e.streamTail).toContain('"note":"' + secret + ' 199"');
  // Through the text door: detail carries it, the message does not.
  const te = cliTextError(e, "claude-cli-retrieve", { streamTail: e.streamTail });
  expect(te.message).not.toContain(secret);
  expect((te.detail as { streamTail: string }).streamTail).toContain(secret);
});

test("retrieve silence: a real answer still passes", () => {
  const run = parseRetrieveStream(lines(INIT, { type: "result", subtype: "success", is_error: false, result: "{\"ok\":1}" }));
  expect(run.text).toBe('{"ok":1}');
});
