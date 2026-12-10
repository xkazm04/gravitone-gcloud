// The Score clock's cue drag (_edit/CutClock.tsx): a drag the browser cancels, or whose pointer
// capture is lost, ends with no drop, and a later unrelated lift cannot apply it. The unit lane has
// no DOM, so the clock is called as a function under a small hook runtime (useState / useRef mocked,
// useEffect inert) and events are dispatched the way React does: target up through its ancestors.
import { describe, expect, test, vi } from "vitest";

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0 }));
vi.mock("react", async (importOriginal) => {
  const R = await importOriginal<typeof import("react")>();
  const slot = <T>(init: () => T): number => {
    const i = hooks.i++;
    if (!(i in hooks.slots)) hooks.slots[i] = init();
    return i;
  };
  return {
    ...R,
    useEffect: () => undefined,
    useState: <T>(init: T) => {
      const i = slot(() => init);
      return [hooks.slots[i] as T, (v: T | ((x: T) => T)) => void (hooks.slots[i] = typeof v === "function" ? (v as (x: T) => T)(hooks.slots[i] as T) : v)];
    },
    useRef: <T>(init: T) => hooks.slots[slot(() => ({ current: init }))] as { current: T },
  };
});

import { CutClock, type Drop } from "../../app/(studio)/projects/[id]/[part]/_edit/CutClock.tsx";

type El = { readonly type: unknown; readonly props: Readonly<Record<string, unknown>> };
type Ev = { stopped: boolean; readonly clientX: number; readonly pointerId: number; stopPropagation(): void; readonly currentTarget: { setPointerCapture(id: number): void } };
const isEl = (x: unknown): x is El => typeof x === "object" && x !== null && "props" in x && "type" in x;
const kids = (e: El): El[] => [e.props["children"]].flat(Infinity).filter(isEl);
function pathTo(root: El, hit: (e: El) => boolean): El[] | null {
  if (hit(root)) return [root];
  for (const k of kids(root)) {
    const p = pathTo(k, hit);
    if (p !== null) return [root, ...p];
  }
  return null;
}
const ev = (clientX: number): Ev => ({ stopped: false, clientX, pointerId: 1, stopPropagation() { this.stopped = true; }, currentTarget: { setPointerCapture: () => undefined } });

const scenes = [0, 1, 2].map((i) => ({ id: `s${i}`, index: i + 1, label: `scene ${i}`, startS: i * 10, durS: 10 })) as never;

function mount() {
  hooks.slots = [];
  const drops: Drop[] = [];
  let tree: El;
  const render = (): void => {
    hooks.i = 0;
    const out = CutClock({
      label: "score", totalS: 30, scenes, zoom: 1, clock: null, selected: null, sceneLane: false,
      lanes: [{ id: "music", label: "music", drag: true, blocks: [{ id: "cue", startS: 0, durS: 10, label: "cue", look: "ok" }] }],
      onSelect: () => undefined, onDrop: (d: Drop) => void drops.push(d),
    } as never);
    if (!isEl(out)) throw new Error("CutClock drew no element");
    tree = out;
  };
  render();
  const fire = (type: string, e: Ev): void => {
    const path = pathTo(tree, (x) => x.props["data-block"] === "cue");
    if (path === null) throw new Error("the cue is not drawn");
    for (const el of path.reverse()) {
      const h = el.props[type];
      if (typeof h === "function") (h as (e: Ev) => void)(e);
      if (e.stopped) break;
    }
    render();
  };
  return { drops, fire };
}

describe("the Score clock's cue drag", () => {
  test("a lift after a drag drops the cue (the instrument works)", () => {
    const c = mount();
    c.fire("onPointerDown", ev(0));
    c.fire("onPointerMove", ev(5000));
    c.fire("onPointerUp", ev(5000));
    expect(c.drops).toHaveLength(1);
  });

  test.each(["onPointerCancel", "onLostPointerCapture"])("%s ends the drag and a later lift drops nothing", (type) => {
    const c = mount();
    c.fire("onPointerDown", ev(0));
    c.fire("onPointerMove", ev(5000));
    c.fire(type, ev(5000));
    c.fire("onPointerMove", ev(5000));
    c.fire("onPointerUp", ev(5000));
    expect(c.drops).toEqual([]);
  });
});
