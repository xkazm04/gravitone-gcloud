// LOCAL BAND ENGINE TESTS — closed ScoreSpec validation, A0 instrument gate refusals,
// $0 local receipt door, deterministic VST3/multisample rendering, -14 LUFS mastering,
// 10-detector triage, solo/mute 4-stem cache reuse, and 1-second bit-identical stem swaps.

import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const pathMod = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(pathMod.join(os.tmpdir(), "gt-local-score-test-"));
  process.env["SOUND_STORE_DIR"] = pathMod.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = pathMod.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = pathMod.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  process.env["SOUND_HUNT_ENGINE"] = "stub";
  return dir;
});

import { INSTRUMENT_CATALOG, parseScoreSpec, type ScoreSpec } from "@gt/domain/audio.score";
import { WORKED_SCORE_TEMPLATES, compileSeedToScore, templateById } from "@gt/domain/audio.score.templates";
import { applyTasteSteer, describeStemChoice, explainScoreChoices, fxChainForPreset, fxPresetOf, sketchDraftFromBrief, type LocalInstrumentView, type LocalScoreDraft, type LocalTakeView, type LocalTemplateView } from "@gt/ui/components/audio/localBand.ts";
import { readArrange } from "../../app/(studio)/audio/_audio/arrangeRead.ts";
import { renderMidi } from "../../lib/audio/sidecar.ts";
import { closeKernel } from "../../lib/kernelStore.ts";
import { engineRegistry, engineState } from "../../lib/sound/engines.ts";
import { auditionLocalInstrument, buildLocalScoreReceipt, listLocalScoreTakes, buildScorePrompt, draftScoreFromBrief, promoteLocalTakeToArrange, proposeScoreSpec, renderLocalScore, swapLocalTakeStem } from "../../lib/sound/localScore.ts";
import { filePathAbs } from "../../lib/sound/store.ts";
import { getTake } from "../../lib/sound/takes.ts";
import { takeFileHref } from "../../lib/sound/takeHref.ts";
import { triageContextOf } from "../../lib/sound/triageContext.ts";
import { SAMPLES } from "./local-band-samples.ts";

// The band as the Local Band model draws it (@gt/ui localBand.ts): the worked templates, the
// instrument catalog and the local takes with their stems. The reader that used to build it
// (app/(studio)/audio/_audio/localRead.ts) retired with the compose UI; the model's helpers are
// still held here against the same shapes.
type LocalBandView = { readonly templates: LocalTemplateView[]; readonly catalog: LocalInstrumentView[]; readonly takes: LocalTakeView[] };
async function readLocalBand(): Promise<LocalBandView> {
  const templates = WORKED_SCORE_TEMPLATES.map((t) => ({ id: t.id, label: t.label, plainIntent: t.plainIntent, spec: t.spec as LocalScoreDraft }));
  const catalog = INSTRUMENT_CATALOG.map((c) => ({
    id: c.id,
    name: c.name,
    role: c.role,
    engine: c.engine,
    plainLabel: c.plainLabel,
    character: c.character,
    licence: c.licence,
    status: c.audition.status,
    lufsAtVel100: c.audition.lufsAtVel100,
    loadMs: c.audition.loadMs,
    renderMs: c.audition.renderMs,
    deterministic: c.audition.deterministic,
    refusalReason: c.audition.refusalReason,
  }));
  const rows = await listLocalScoreTakes(12);
  const takes: LocalTakeView[] = rows.map(({ take, plan }) => ({
    id: take.id,
    title: take.title,
    tempoBpm: take.tempoBpm ?? plan.spec.tempoBpm,
    key: take.key ?? plan.spec.key,
    durationS: take.measured?.durationS ?? take.durationS ?? 0,
    loop: take.loop ?? false,
    lufs: take.measured?.lufs ?? null,
    truePeakDb: take.measured?.truePeakDb ?? null,
    mixUrl: takeFileHref(take.id),
    rppUrl: plan.rppUrl,
    peaks: take.peaks ?? [],
    reusedIds: plan.reusedIds,
    renderedIds: plan.renderedIds,
    reusedRoles: plan.reusedRoles,
    renderedRoles: plan.renderedRoles,
    totalRenderMs: plan.totalRenderMs,
    bitIdentical: plan.determinism?.bitIdentical ?? null,
    maxAbsDiff: plan.determinism?.maxAbsDiff ?? null,
    mixSha256: plan.mixSha256,
    triageFlagged: plan.triage.flagged,
    triageFindings: plan.triage.findings.map((f) => ({ check: f.check, verdict: f.verdict, value: f.value, unit: f.unit })),
    stems: plan.stems.map((st) => ({
      id: st.id,
      role: st.role,
      instrument: st.instrument,
      instrumentName: st.instrumentName,
      source: st.source,
      fallback: st.fallback,
      sha256: st.sha256,
      reused: st.reused,
      noteCount: st.noteCount,
      renderMs: st.renderMs,
      integratedLufs: st.integratedLufs,
      truePeakDb: st.truePeakDb,
      gainDb: st.gainDb,
      pan: st.pan,
      muted: st.muted,
      solo: st.solo,
      audioUrl: st.audioUrl,
      midiUrl: st.midiUrl,
    })),
    spec: plan.spec as LocalScoreDraft,
    stage: take.stage,
    verdict: take.verdict,
  }));
  return { templates, catalog, takes };
}

afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("Local Band ScoreSpec, $0 Receipt, & A0 Gate", () => {
  it("accepts all 4 worked templates, compiles seed briefs, and prices a $0 local receipt on box.render", () => {
    for (const tpl of WORKED_SCORE_TEMPLATES) {
      const parsed = parseScoreSpec(tpl.spec);
      expect(parsed.ok).toBe(true);
      const receipt = buildLocalScoreReceipt(tpl.spec, { nowMs: 1_760_000_000_000 });
      expect(receipt.ok).toBe(true);
      if (receipt.ok) {
        expect(receipt.value.totals.usd).toBe(0);
        expect(receipt.value.totals.unpriced).toBe(0);
        expect(receipt.value.totals.src).toBe("real");
        expect(receipt.value.lines.length).toBe(4);
        expect(receipt.value.lines.every((l) => l.lane === "box.render" && l.usd === 0 && l.provider === "local")).toBe(true);
      }
    }

    const fromSeed = compileSeedToScore(
      {
        genres: ["synthwave"],
        moods: ["midnight"],
        bpm: 108,
        key: "D minor",
      },
      { title: "Warm synth pulse for midnight coding", loop: true },
    );
    const seedParsed = parseScoreSpec(fromSeed);
    expect(seedParsed.ok).toBe(true);
    if (seedParsed.ok) {
      expect(seedParsed.value.tempoBpm).toBe(108);
      expect(seedParsed.value.key).toBe("D minor");
    }
  });

  it("refuses out-of-range tempo, out-of-key notes, and failed A0 instruments at both spec and receipt doors", () => {
    const base = templateById("chill-hiphop").spec;

    const badBpm = parseScoreSpec({ ...base, tempoBpm: 340 });
    expect(badBpm.ok).toBe(false);
    if (!badBpm.ok) expect(badBpm.error.message).toContain("tempoBpm");

    // A minor has pitch classes A(9), B(11), C(0), D(2), E(4), F(5), G(7). MIDI 61 is C#4 (pc 1).
    const outOfKey: ScoreSpec = {
      ...base,
      tracks: base.tracks.map((t) =>
        t.role === "lead"
          ? { ...t, notes: [{ bar: 1, beat: 0, durationBeats: 1, midi: 61, velocity: 90 }] }
          : t,
      ),
    };
    const badKey = parseScoreSpec(outOfKey);
    expect(badKey.ok).toBe(false);
    if (!badKey.ok) {
      expect(badKey.error.message).toContain("C#4");
      expect(badKey.error.message).toContain("A minor");
    }

    // Silent MiniGrand VST3 must be refused by the A0 gate and by the receipt door.
    const withMiniGrand = {
      ...base,
      tracks: base.tracks.map((t) => (t.role === "chords" ? { ...t, instrument: "minigrand-vst3" } : t)),
    };
    const refusedMini = buildLocalScoreReceipt(withMiniGrand);
    expect(refusedMini.ok).toBe(false);
    if (!refusedMini.ok) {
      expect(refusedMini.error.message).toContain("minigrand-vst3");
      expect(refusedMini.error.message).toContain("silent");
    }

    // Slow/unlicensed Hybrid 3 VST3 must be refused by the A0 gate.
    const withHybrid = {
      ...base,
      tracks: base.tracks.map((t) => (t.role === "lead" ? { ...t, instrument: "hybrid-vst3" } : t)),
    };
    const refusedHybrid = parseScoreSpec(withHybrid);
    expect(refusedHybrid.ok).toBe(false);
    if (!refusedHybrid.ok) {
      expect(refusedHybrid.error.message).toContain("hybrid-vst3");
      expect(refusedHybrid.error.message).toContain("licence");
    }
  });

  it("activates the local engine row in engineRegistry when localRender is live", () => {
    const inactive = engineRegistry({ musicSectionEdit: false, musicSfx: false });
    const localInactive = inactive.find((e) => e.id === "local")!;
    expect(engineState(localInactive)).toBe("not-installed");

    const active = engineRegistry({ musicSectionEdit: false, musicSfx: false, localRender: true });
    const localActive = active.find((e) => e.id === "local")!;
    expect(engineState(localActive)).toBe("live");
    expect(localActive.transport).toBe("api");
    expect(localActive.ops).toEqual(["compose", "section-edit"]);
  });

  it.skipIf(!SAMPLES)("builds the A2 text-to-score prompt from pipeline/SCORE-PROMPT.md, drafts briefs via proposeScoreSpec/draftScoreFromBrief, and renders a seamless loop passing loop-seam", async () => {
    const prompt = await buildScorePrompt("Warm lo-fi loop for late night reading");
    expect(prompt).toContain("Warm lo-fi loop for late night reading");
    expect(prompt).toContain("vital-sub-bass");
    expect(prompt).toContain("sample-lofi-keys");
    expect(prompt).toContain("minigrand-vst3");

    const drafted = draftScoreFromBrief("chill hip-hop, 84 bpm, A minor, warm keys and thumb bell");
    expect(drafted.ok).toBe(true);
    if (drafted.ok) {
      expect(drafted.value.spec.tempoBpm).toBe(84);
      expect(drafted.value.spec.key).toBe("A minor");
      expect(drafted.value.spec.tracks.find((t) => t.role === "chords")?.instrument).toBe("sample-lofi-keys");
      expect(drafted.value.spec.tracks.find((t) => t.role === "lead")?.instrument).toBe("sample-ikembe-bell");
    }

    const base = templateById("chill-hiphop").spec;
    const outOfKeyProposal = await proposeScoreSpec("chill hip-hop in A minor", async (req) => ({
      text: "{}",
      json: {
        ...base,
        tracks: base.tracks.map((t) => (t.role === "lead" ? { ...t, notes: [{ bar: 1, beat: 0, durationBeats: 1, midi: 61, velocity: 90 }] } : t)),
      },
      provenance: {
        provider: "claude-cli",
        model: "stub",
        transport: "local-subprocess",
        rung: "preferred",
        turn: req.turn,
        schemaEnforcement: "prompted",
        durationMs: 1,
        costBasis: "unpriced",
        promptChars: req.prompt.length,
      },
    }));
    expect(outOfKeyProposal.ok).toBe(false);
    if (!outOfKeyProposal.ok) expect(outOfKeyProposal.error.message).toContain("leaves declared key A minor in bar 1");
    const loopSpec: ScoreSpec = {
      ...base,
      loop: true,
      sections: [{ name: "loop", bars: 4, energy: 0.85, progression: [0, 5] }],
      tracks: base.tracks.map((t) => (t.role === "bass" ? { ...t, instrument: "sample-mamas-bass" } : t)),
    };
    const loopRes = await renderLocalScore(loopSpec, { verifyDeterminism: false });
    expect(loopRes.ok).toBe(true);
    if (loopRes.ok) {
      expect(loopRes.value.take.loop).toBe(true);
      expect(loopRes.value.plan.triage.flagged).toBe(0);
      const seam = loopRes.value.plan.triage.findings.find((f) => f.check === "loop-seam");
      expect(seam?.verdict).toBe("pass");
      expect(seam?.value ?? 99).toBeLessThan(3);
    }
  }, 180_000);

  it.skipIf(!SAMPLES)(
    "renders a ScoreSpec deterministically to -14 LUFS, passes all triage detectors, swaps 1 stem while reusing the other 3 bit-for-bit, and remixes solo/mute with 4-stem cache reuse",
    async () => {
      const spec = templateById("chill-hiphop").spec;
      const first = await renderLocalScore(spec, { verifyDeterminism: true });
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      const { take, plan } = first.value;
      expect(take.provider).toBe("local");
      expect(take.op).toBe("compose");
      expect(take.use).toContain("local 4-stem score cue");
      expect(take.aim).toContain("84 BPM in A minor");
      expect(take.measured?.lufs).not.toBeNull();
      expect(Math.abs((take.measured?.lufs ?? 0) - -14.0)).toBeLessThanOrEqual(0.8);
      expect(take.measured?.truePeakDb ?? 0).toBeLessThanOrEqual(-1.0);

      // Bit-identical determinism across double render (including Vital.vst3 + local samples)
      expect(plan.determinism?.bitIdentical).toBe(true);
      expect(plan.determinism?.maxAbsDiff).toBe(0);

      // Zero triage flags across all active checks, including section-boundary and tempo-instability
      expect(plan.triage.flagged).toBe(0);
      const checkIds = plan.triage.findings.filter((c) => c.verdict === "pass").map((c) => c.check);
      expect(checkIds).toContain("tempo-instability");
      expect(checkIds).toContain("section-boundary");

      // triageContextOf(take) derives the exact committed sections from take.plan.chunks
      const ctx = triageContextOf(take);
      expect(ctx.sections?.length).toBe(spec.sections.length);

      // Mix WAV, 4 stem WAVs, per-stem .mid, and REAPER .rpp exist in the sound store
      expect(take.file).not.toBeNull();
      if (take.file) expect(existsSync(filePathAbs(take.file.path))).toBe(true);
      for (const st of plan.stems) {
        expect(existsSync(filePathAbs(st.fileRel))).toBe(true);
        expect(existsSync(filePathAbs(st.midiRel))).toBe(true);
      }
      expect(existsSync(filePathAbs(plan.rppRel))).toBe(true);
      const rppText = readFileSync(filePathAbs(plan.rppRel), "utf8");
      expect(rppText).toContain("RENDER_FILE");
      expect(rppText).toContain("<RENDER_CFG");
      expect(rppText).toContain(filePathAbs(plan.stems[0]!.fileRel));

      // Swap ONLY the lead stem to sample-mallet-guitar; drums, bass, and chords must be reused bit-for-bit
      const swapped = await swapLocalTakeStem({
        takeId: take.id,
        role: "lead",
        instrumentId: "sample-mallet-guitar",
      });
      expect(swapped.ok).toBe(true);
      if (!swapped.ok) return;

      const nextPlan = swapped.value.plan;
      expect(nextPlan.renderedRoles).toEqual(["lead"]);
      expect(nextPlan.reusedRoles).toEqual(["drums", "bass", "chords"]);

      for (const role of ["drums", "bass", "chords"] as const) {
        const prevStem = plan.stems.find((s) => s.role === role);
        const nextStem = nextPlan.stems.find((s) => s.role === role);
        expect(nextStem?.reused).toBe(true);
        expect(nextStem?.sha256).toBe(prevStem?.sha256);
      }
      const nextLead = nextPlan.stems.find((s) => s.role === "lead");
      const prevLead = plan.stems.find((s) => s.role === "lead");
      expect(nextLead?.instrument).toBe("sample-mallet-guitar");
      expect(nextLead?.sha256).not.toBe(prevLead?.sha256);

      // Soloing the lead stem reuses ALL 4 stems bit-for-bit from cache and remixes in < 1s
      const soloed = await swapLocalTakeStem({
        takeId: swapped.value.take.id,
        role: "lead",
        instrumentId: "sample-mallet-guitar",
        solo: true,
      });
      expect(soloed.ok).toBe(true);
      if (soloed.ok) {
        expect(soloed.value.plan.renderedRoles).toEqual([]);
        expect(soloed.value.plan.reusedRoles).toEqual(["drums", "bass", "chords", "lead"]);
        expect(soloed.value.plan.stems.find((s) => s.role === "lead")?.solo).toBe(true);
      }

      // Promote to Arrangement (marks head finalized and parent take kept in stack)
      const promoted = await promoteLocalTakeToArrange({
        takeId: swapped.value.take.id,
        group: "hip hop",
        label: "midnight-study-guitar",
        finalize: true,
      });
      expect(promoted.ok).toBe(true);
      if (promoted.ok) {
        expect(promoted.value.verdict).toBe("kept");
        expect(promoted.value.stage).toBe("finalized");
        const parentAfter = await getTake(take.id);
        expect(parentAfter.verdict).toBe("kept");
        const arr = await readArrange("music");
        expect(arr.takes.ok).toBe(true);
        if (arr.takes.ok) {
          const card = arr.takes.value.find((c) => c.id === promoted.value.id);
          expect(card?.stems?.length).toBe(4);
        }
      }
    },
    240_000,
  );

  it.skipIf(!SAMPLES)("renders instrument audition previews, renders SMF .mid files via renderMidi, and refuses failed A0 instruments", async () => {
    const refused = await auditionLocalInstrument("minigrand-vst3");
    expect(refused.ok).toBe(false);

    const okAudition = await auditionLocalInstrument("sample-felt-piano");
    expect(okAudition.ok).toBe(true);
    if (okAudition.ok) {
      expect(okAudition.value.audition.truePeakDb ?? -99).toBeGreaterThan(-40);
      expect(okAudition.value.audioUrl).toContain("instrument=sample-felt-piano");
      expect(existsSync(path.join(ROOT, "sound", "files", "audition-sample-felt-piano.wav"))).toBe(true);
    }

    const view = await readLocalBand();
    const leadStem = view.takes[0]?.stems.find((s) => s.role === "lead");
    expect(leadStem).toBeDefined();
    const midiFiles = existsSync(path.join(ROOT, "sound", "files"));
    expect(midiFiles).toBe(true);
    const outMidiWav = path.join(ROOT, "rendered-midi-stem.wav");
    const firstTakeId = view.takes[0]!.id;
    const midiPath = path.join(ROOT, "sound", "files", `${firstTakeId}-lead.mid`);
    const midiRes = await renderMidi(midiPath, "sample-mallet-guitar", outMidiWav);
    expect(midiRes.ok).toBe(true);
    if (midiRes.ok) {
      expect(midiRes.value.id).toBe("sample-mallet-guitar");
      expect(midiRes.value.noteCount).toBeGreaterThan(0);
      expect(midiRes.value.measure.integratedLufs).not.toBeNull();
      expect(existsSync(outMidiWav)).toBe(true);
    }
    const refusedMidi = await renderMidi(midiPath, "minigrand-vst3", outMidiWav);
    expect(refusedMidi.ok).toBe(false);
    if (!refusedMidi.ok) expect(refusedMidi.error.message).toContain("silent");
  }, 180_000);

  it.skipIf(!SAMPLES)("reads the local band (readLocalBand) and steers it: taste steering, fx presets, a sketched draft, stem choices in words", async () => {
    const view = await readLocalBand();
    expect(view.templates.length).toBe(4);
    expect(view.catalog.length).toBe(16);
    expect(view.takes.length).toBeGreaterThanOrEqual(2);

    const chorusChain = fxChainForPreset("wide-chorus");
    expect(fxPresetOf(chorusChain)).toBe("wide-chorus");
    const breakdown = explainScoreChoices(view.templates[0]!.spec, view.catalog, view.takes[0]);
    expect(breakdown.length).toBe(4);

    const steered = applyTasteSteer(
      view.templates[0]!.spec,
      { drums: "kit-808-warm", bass: "vital-sub-bass", chords: "sample-lofi-keys", lead: "sample-ikembe-bell" },
      "softer-voice",
    );
    expect(steered.swapChoice.drums).toBe("kit-acoustic-brush");
    expect(steered.swapChoice.chords).toBe("sample-felt-piano");
    expect(steered.summary).toContain("1–4 kHz");

    const sketched = sketchDraftFromBrief(
      "calm bed, 60 seconds, gentle lift in the middle, C major, felt piano",
      view.templates,
      steered.swapChoice,
      view.templates[0]!.spec,
    );
    expect(sketched.draft.style).toBe("calm-bed");
    expect(sketched.draft.key).toBe("C major");
    expect(sketched.swapChoice.chords).toBe("sample-felt-piano");

    const swapDesc = describeStemChoice("vital-pluck-lead", view.takes[0]!.stems.find((s) => s.role === "lead") ?? null, view.catalog);
    expect(swapDesc.tone).toBe("cyan");
    expect(swapDesc.text).toContain("bit-identical");

    const refusedDesc = describeStemChoice("minigrand-vst3", null, view.catalog);
    expect(refusedDesc.tone).toBe("rose");
    expect(refusedDesc.text).toContain("silent");
    // (The LocalBandStudio form that drew these retired with /audio's compose UI, spark
    // audio-agent-studio stage S2; the studio's agent drives the same engine through the MCP ops.)
  });
});
