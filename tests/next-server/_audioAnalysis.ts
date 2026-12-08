// A STUB ANALYSER for the doors that measure a returned file before filing it (lib/sound/suno/measure.ts
// analyzeBytes). The real one is the audio sidecar - a Python process that outlasts a test's patience
// under load - so a test hands this, or fails it in the sidecar's own sentence.
import { err, ok, type Result } from "@gt/domain/errors";

import type { AudioAnalysis } from "../../lib/audio/sidecar.ts";

export const STUB_ANALYSIS: AudioAnalysis = {
  durationS: 2,
  analysisRate: 22050,
  tempo: { bpm: 120, trackerBpm: 120, alt: [], beats: 4, method: "stub" },
  key: { name: "A minor", strength: 0.5, correlation: 0.5, runnerUp: { name: "C major", correlation: 0.3 }, method: "stub" },
  measure: { integratedLufs: -14.2, truePeakDb: -1.5, lra: 3, clippedSamples: 0, leadSilenceS: 0, tailSilenceS: 0, durationS: 2 },
};

export const stubAnalyze = async (_file: string): Promise<Result<AudioAnalysis>> => ok(STUB_ANALYSIS);

export const failingAnalyze =
  (message = "audio sidecar analyze: could not decode the file") =>
  async (_file: string): Promise<Result<AudioAnalysis>> =>
    err("invalid", message);
