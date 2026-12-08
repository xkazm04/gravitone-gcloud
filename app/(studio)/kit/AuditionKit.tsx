"use client";

// THE CASTING BOARD over the fixture universe's round (../games/_port/fixtureCasting.ts): ready, kept and cast, failed,
// waiting, a design whose pick found no free slot; then the same round dry and only listened to. The clips are silence
// held inline, so a play mark moves and nothing is fetched. The page's keys stay the page's.
import type { SlateRoundView } from "@gt/domain/voiceSlate";
import { Audition } from "@gt/ui/components/audition/Audition.tsx";

import { FIXTURE_SLATE } from "../games/_port/fixtureCasting.ts";
import { Section, Spec } from "./Spec.tsx";

const RECORDING: SlateRoundView = { ...FIXTURE_SLATE, job: { id: "job:kit", state: "running", done: 6, total: 9, dry: false } };
const DRY: SlateRoundView = { ...FIXTURE_SLATE, candidates: FIXTURE_SLATE.candidates.slice(0, 1) };
const done = async (): Promise<undefined> => undefined;

export function AuditionSection() {
  return (
    <Section id="audition">
      <Spec names={["Audition", "AuditionHead", "AuditionRow"]} source="audition/Audition.tsx" wide>
        <Audition who="Narrator" round={RECORDING} keys={false} cast={{ voiceId: "r1-v1", word: "cast" }} making={{ voiceId: "r1-v4-p2", state: "failed", error: 'voice: 30 of 30 voice slots are used; "Narrator" needs a free one, or a Voice Library voice, which takes none' }} onMark={done} onPick={done} />
        <Audition who="Narrator, dry" round={DRY} keys={false} />
      </Spec>
    </Section>
  );
}
