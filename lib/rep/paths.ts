// WHERE THE REPERTORY LIVES. One root, `foundry-out/robot-world/` (git-ignored), or REP_ROOT. Read per call,
// so a test points REP_ROOT at a temp folder and nothing it does reaches the operator's world.

import path from "node:path";

import { RepError } from "./types.ts";

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/;
/** An id is a folder name and a segment of a verdict doc id: no dot, no slash, no colon. */
export const isRepId = (x: string): boolean => ID_RE.test(x);

function id(x: string, noun: string): string {
  if (!isRepId(x)) throw new RepError(`"${x}" is not a ${noun} id.`);
  return x;
}

export function repRoot(): string {
  const o = process.env["REP_ROOT"]?.trim();
  return o ? path.resolve(o) : path.join(process.cwd(), "foundry-out", "robot-world");
}

export const kitDir = (): string => path.join(repRoot(), "kit");
export const kitFile = (): string => path.join(kitDir(), "kit.json");
export const shelfDir = (): string => path.join(kitDir(), "shelf");
export const shelfFile = (): string => path.join(shelfDir(), "shelf.json");
export const castDir = (cast: string): string => path.join(kitDir(), "cast", id(cast, "cast"));
export const setDir = (set: string): string => path.join(kitDir(), "sets", id(set, "set"));
/** The folder a skin's art is read from: `house` is the kit itself, any other skin is `kit/skins/<skin>/`. */
export const skinDir = (skin: string): string => (skin === "house" ? kitDir() : path.join(kitDir(), "skins", id(skin, "skin")));
export const cardFile = (skin: string, cast: string, pose: string): string => path.join(skinDir(skin), "cast", id(cast, "cast"), "cards", `${id(pose, "pose")}.png`);

export const sketchesDir = (): string => path.join(repRoot(), "sketches");
export const sketchDir = (sketch: string): string => path.join(sketchesDir(), id(sketch, "sketch"));
export const sketchFile = (sketch: string): string => path.join(sketchDir(sketch), "sketch.json");
export const gatesFile = (sketch: string): string => path.join(sketchDir(sketch), "gates.json");
export const takesDir = (sketch: string): string => path.join(sketchDir(sketch), "takes");

export const imageTurnsFile = (): string => path.join(repRoot(), "ledger", "image-turns.jsonl");
export const dispatchDir = (): string => path.join(repRoot(), "dispatch");
export const deskDir = (): string => path.join(repRoot(), "desk");
export const deskFile = (): string => path.join(deskDir(), "reel.html");
