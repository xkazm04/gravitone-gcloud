"use client";

// The casting board's section. The board itself comes by its own chunk, as it does in the two rooms that open it: every
// kit page shares one first load, and only the audio group draws this.
import dynamic from "next/dynamic";

import { Section, Spec } from "./Spec.tsx";

const Boards = dynamic(() => import("./AuditionBoards.tsx").then((x) => x.AuditionBoards));

export function AuditionSection() {
  return (
    <Section id="audition">
      <Spec names={["Audition", "AuditionHead", "AuditionRow"]} source="audition/Audition.tsx" wide>
        <Boards />
      </Spec>
    </Section>
  );
}
