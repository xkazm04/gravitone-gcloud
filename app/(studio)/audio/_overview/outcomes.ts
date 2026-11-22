// WHAT COMES OUT OF EACH ROOM (spark audio-compose-unify, owner 2026-11-22: "add everywhere what to expect").
// The overview's own table, never a field on the shared nav model (the column draws no sentence). Every line's
// grammatical subject is the WORK - a track, a take, a rule - never the room (CLAUDE.md "The app does not
// explain itself"), and every line is held to the twelve-word rule by the test that reads `hintWords`.
import type { Section } from "../_audio/desk.ts";

export const OUTCOMES: Readonly<Record<Exclude<Section, "overview">, string>> = {
  compose: "An idea in words becomes a track, with its parts and stems.",
  cover: "A reference song becomes five YuE2 covers, judged side by side.",
  hunt: "One idea branches into priced variations; the crowned take is kept.",
  arrange: "Kept takes stack as versions and move stage by stage to final.",
  songlab: "YuE2 takes meet in a blind knockout until one song wins.",
  rubric: "Every judged take scored one to ten on each dimension.",
  strengths: "Each provider's strengths by facet, from three takes up.",
  lessons: "Briefing rules from real takes: when X, brief Y, because Z.",
  batch: "One brief rendered N times shows how far a provider spreads.",
  release: "Kept takes become a single, EP or album with its sleeve.",
};
