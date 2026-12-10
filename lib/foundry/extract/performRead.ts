// PERFORM A READ — one source's readback: the image is read and the vision model
// returns the observables for it. A refused readback is recorded on the source;
// an over-budget refusal stops the run for money instead.

import { callTrail, type EngineIO } from "./engine";
import { tripped } from "./breaker";
import { log } from "./journal";
import { isReadback, logOffVocabulary, msg, passDeath, setStage } from "./performCommon";
import { placeLate } from "./performGroup";
import { readbackInstruction, singletonInstruction } from "./prompts";
import { READBACK_SCHEMA, SINGLETON_SCHEMA } from "./vocabulary";
import { book, isOverBudget, stopFor } from "./spend";
import type { ExtractManifest } from "./types";
import { unitLabel, type Unit } from "./units";
import { VOCAB_VERSION } from "@/lib/vocab/cinematography";

export async function performRead(m: ExtractManifest, io: EngineIO, unit: Extract<Unit, { kind: "read" }>): Promise<void> {
  setStage(m, "reading");
  const s = m.sources.find((x) => x.id === unit.source)!;
  const singleton = m.options.grouping === "none";
  try {
    const img = await io.readImage(s.file);
    const instruction = singleton ? singletonInstruction() : readbackInstruction();
    const r = await io.recognize(img, instruction, singleton ? SINGLETON_SCHEMA : READBACK_SCHEMA);
    book(m, io, "read", "recognize", r);
    s.read_call = callTrail(r, instruction);
    if (!isReadback(r.value)) throw new Error("the readback did not carry every observable");
    s.readback = { ...r.value, dominant_colours: Array.isArray(r.value.dominant_colours) ? r.value.dominant_colours.slice(0, 5).map(String) : [], vocabVersion: VOCAB_VERSION };
    m.engines.vision = r.model;
    logOffVocabulary(m, io, `read ${s.id}`, s.readback);
    log(m, io, `read ${s.id} (${s.name}): ${s.readback.render_mode}, ${s.readback.palette_strategy}`);
    // A retry can read a source the run grouped without (performGroup.ts placeLate).
    placeLate(m, io, { id: s.id, name: s.name, readback: s.readback });
  } catch (e) {
    passDeath(e);
    if (isOverBudget(e)) {
      stopFor(m, io, "period-ceiling", `The spend window refused ${unitLabel(unit)}: ${msg(e)}`);
      return;
    }
    s.error = msg(e);
    log(m, io, `read ${s.id} failed: ${s.error}`);
    tripped(m, io, s.error);
    return;
  }
  m.fail_streak = 0;
}
