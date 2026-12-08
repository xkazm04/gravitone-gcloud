// THE AUTHORED FIELD ORDER IS REQUESTED (lib/text/providers/google.ts toResponseSchema): every object of a
// natively enforced schema carries `propertyOrdering`, its own key order, at every depth. These cases read what
// is SENT, over a fake fetch; whether the model keeps the order is not something they can see.

import { afterEach, describe, expect, it, vi } from "vitest";

import { IDEAS_SCHEMA } from "../../lib/ads/validate.ts";
import { googleProvider, toResponseSchema } from "../../lib/text/providers/google.ts";

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => v !== null && typeof v === "object" && !Array.isArray(v);

/** Every object schema under `node`, by path: its keys as written, and the order it asks for. */
function objects(node: unknown, at = "$"): { at: string; keys: string[]; order: unknown }[] {
  if (!isNode(node)) return [];
  const props = isNode(node.properties) ? node.properties : undefined;
  return [
    ...(props ? [{ at, keys: Object.keys(props), order: node.propertyOrdering }] : []),
    ...Object.entries(props ?? {}).flatMap(([k, v]) => objects(v, `${at}.${k}`)),
    ...objects(node.items, `${at}[]`),
  ];
}

/** The schema without the orderings: what is left must be what was sent before. */
const unordered = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(unordered) : isNode(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "propertyOrdering").map(([k, x]) => [k, unordered(x)])) : v;

async function sent(schema: Node): Promise<{ body: Node; enforcement: string }> {
  vi.stubEnv("GOOGLE_AI_API_KEY", "test-key");
  let body: Node = {};
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    body = JSON.parse(String(init.body)) as Node;
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{}" }] }, finishReason: "STOP" }] }), { status: 200 });
  });
  const r = await googleProvider().reason({ turn: "ad-ideas", prompt: "p", schema }, 5000);
  return { body, enforcement: r.provenance.schemaEnforcement };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the field order of a native schema", () => {
  it("the ideas schema is sent with its authored order at every depth, and is otherwise unchanged", async () => {
    const { body, enforcement } = await sent(IDEAS_SCHEMA);
    expect(enforcement).toBe("native");
    const native = (body.generationConfig as Node).responseSchema;
    const authored = objects(IDEAS_SCHEMA);
    expect(authored.length).toBeGreaterThan(2);
    expect(objects(native)).toEqual(authored.map((o) => ({ ...o, order: o.keys })));
    expect(unordered(native)).toEqual(IDEAS_SCHEMA);
  });

  it("the order is the keys' own, not the alphabet's and not `required`'s", () => {
    const s = { type: "object", properties: { why: { type: "string" }, score: { type: "number" }, also: { type: "string" } }, required: ["score", "why"] };
    expect(toResponseSchema(s)).toEqual({ ...s, propertyOrdering: ["why", "score", "also"] });
  });

  it("a field that is itself named `properties` is ordered as a field, and gains no sibling", () => {
    const inner = { type: "object", properties: { b: { type: "string" }, a: { type: "string" } } };
    expect(toResponseSchema({ type: "object", properties: { properties: inner, n: { type: "number" } } })).toEqual({
      type: "object",
      properties: { properties: { ...inner, propertyOrdering: ["b", "a"] }, n: { type: "number" } },
      propertyOrdering: ["properties", "n"],
    });
  });

  it("a schema that falls back to prompted enforcement is sent as before: no native schema, no ordering", async () => {
    const s = { type: "object", properties: { v: { oneOf: [{ type: "string" }, { type: "number" }] } } };
    expect(toResponseSchema(s)).toBeNull();
    const { body, enforcement } = await sent(s);
    expect(enforcement).toBe("prompted");
    expect(JSON.stringify(body)).not.toContain("propertyOrdering");
    expect(body.generationConfig).toEqual({});
  });
});
