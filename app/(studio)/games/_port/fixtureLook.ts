// THE LOOK PROPOSALS OF THE FIXTURE UNIVERSE (spark games S3 P0): three HUD styles and two further art styles for each
// game the fixture knows, as the agent would propose them. Authored, not drawn: no HUD carries an ornament and no
// further art style a sample, because nothing was drawn and nothing may be spent. The first art style of every game
// is not here - it is the game's own look, read off the game itself (./look.ts).
//
// Every one is marked `origin: "stand-in"`: written down by a first pick, it still never reads as the agent's.
//
// A game's colours are content, chosen per game (#rrggbbaa), not the studio's tokens; they style a game's frame only.
import type { ArtStyle, HudStyle } from "@gt/domain/gameLook";

const LANTERN_HUD: readonly Omit<HudStyle, "origin">[] = [
  {
    id: "hud-brass-ledger",
    name: "Brass ledger",
    idea: "Subtitles entered in a harbour-master's ledger: book serif on aged paper, names cut in brass.",
    fonts: { display: "cinzel", text: "baskerville" },
    scale: { subtitle: 3.4, speaker: 2.2, choice: 3 },
    colors: { subtitle: "#2b1d0e", speaker: "#8a5a12", panel: "#e9dcc0e6", choice: "#3a2a14f0", choiceText: "#f1e3c2", accent: "#c8922e" },
    panel: { shape: "box", position: "bottom", width: 0.62 },
    choices: { shape: "plate", layout: "stack" },
  },
  {
    id: "hud-rain-placard",
    name: "Rain-soaked placard",
    idea: "Bill-posted words on wet brick: condensed capitals, sodium amber on soot, choices pasted edge to edge.",
    fonts: { display: "plex-condensed", text: "zilla" },
    scale: { subtitle: 3.6, speaker: 2.6, choice: 3.2 },
    colors: { subtitle: "#f4efe4", speaker: "#ffb347", panel: "#0d0f0ccc", choice: "#ffb347e6", choiceText: "#14110c", accent: "#6fa58c" },
    panel: { shape: "bar", position: "bottom", width: 1 },
    choices: { shape: "ribbon", layout: "row" },
  },
  {
    id: "hud-clean-cinema",
    name: "Clean cinema",
    idea: "Film subtitles and nothing else: white words on the picture, choices as quiet title cards.",
    fonts: { display: "cormorant", text: "space-grotesk" },
    scale: { subtitle: 3.2, speaker: 2, choice: 2.8 },
    colors: { subtitle: "#ffffff", speaker: "#d9d9d9", panel: "#00000000", choice: "#00000099", choiceText: "#ffffff", accent: "#e8b04a" },
    panel: { shape: "none", position: "bottom", width: 0.8 },
    choices: { shape: "list", layout: "stack" },
  },
];

const LANTERN_ART: readonly Omit<ArtStyle, "origin">[] = [
  {
    id: "art-woodcut-broadside",
    name: "Woodcut broadside",
    look: "Black-and-white woodcut, heavy carved line and cross-hatching, one spot colour of oxblood, 1880s broadside printing, flat frontal staging, paper grain.",
  },
  {
    id: "art-gaslit-oil",
    name: "Gaslit oil",
    look: "Oil on canvas after a Victorian night painting: thick impasto, gas-lamp halos, brown-gold varnish, docks under moonlit cloud, long lens, wet cobbles.",
  },
];

const TIDE_HUD: readonly Omit<HudStyle, "origin">[] = [
  {
    id: "hud-logbook",
    name: "Logbook",
    idea: "Words written into the keeper's log: names in his hand, the lines in a steady slab.",
    fonts: { display: "caveat", text: "zilla" },
    scale: { subtitle: 3.4, speaker: 3, choice: 3 },
    colors: { subtitle: "#1f2a33", speaker: "#7a3b1d", panel: "#efe6d2e6", choice: "#1f2a33e6", choiceText: "#efe6d2", accent: "#d98e2b" },
    panel: { shape: "box", position: "bottom", width: 0.58 },
    choices: { shape: "list", layout: "stack" },
  },
  {
    id: "hud-lamp-beam",
    name: "Lamp beam",
    idea: "The light's sweep: one amber band across the top, choices lit like signal lamps.",
    fonts: { display: "cinzel", text: "fraunces" },
    scale: { subtitle: 3.2, speaker: 2.2, choice: 2.8 },
    colors: { subtitle: "#fff4dc", speaker: "#ffbf5a", panel: "#101a24d9", choice: "#ffbf5ae6", choiceText: "#101a24", accent: "#8fb3c9" },
    panel: { shape: "bar", position: "top", width: 1 },
    choices: { shape: "pill", layout: "row" },
  },
  {
    id: "hud-storm-glass",
    name: "Storm glass",
    idea: "Cold glass at the side with the sea showing through: condensed names, slate and brine.",
    fonts: { display: "plex-condensed", text: "space-grotesk" },
    scale: { subtitle: 3, speaker: 2.2, choice: 2.8 },
    colors: { subtitle: "#e8f0f4", speaker: "#9cc3d5", panel: "#22313d99", choice: "#e8f0f41f", choiceText: "#e8f0f4", accent: "#d9a441" },
    panel: { shape: "box", position: "side", width: 0.34 },
    choices: { shape: "plate", layout: "grid" },
  },
];

const TIDE_ART: readonly Omit<ArtStyle, "origin">[] = [
  {
    id: "art-linocut-chart",
    name: "Linocut tide chart",
    look: "Two-colour linocut, navy and storm orange on cream, carved swell lines like an old tide chart, 1930s railway-poster flatness, high horizon.",
  },
  {
    id: "art-night-still",
    name: "Night film still",
    look: "Photographic 35mm night still, sodium and moonlight mixed, heavy grain, salt haze, the 1930s coast as a period drama, 40mm lens at eye height.",
  },
];

/** By slug: the HUD trio and the art styles after the game's own. The Lantern Quarter is held under its own slug and
 *  under the read-only copy another device imports (`lantern-foreign`). */
const standIn = <T extends object>(xs: readonly T[]): readonly (T & { readonly origin: "stand-in" })[] => xs.map((x) => ({ ...x, origin: "stand-in" as const }));

export const FIXTURE_LOOKS: Readonly<Record<string, { readonly hud: readonly HudStyle[]; readonly art: readonly ArtStyle[] }>> = {
  "lantern-quarter": { hud: standIn(LANTERN_HUD), art: standIn(LANTERN_ART) },
  "lantern-foreign": { hud: standIn(LANTERN_HUD), art: standIn(LANTERN_ART) },
  "the-tide-clock": { hud: standIn(TIDE_HUD), art: standIn(TIDE_ART) },
};
