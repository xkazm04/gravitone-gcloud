// THE CURATED HUD FACES, self-hosted by next/font at build (no font CDN at runtime): the eight families a game's HUD
// pairs from (@gt/domain/gameLook HUD_FONTS). Two serifs of different temper, a book serif, a slab, a condensed and a
// humanist-grotesque sans, a hand and an inscriptional display face - the range a game's subtitles and choice buttons
// ask for, from ledger to placard to cinema card.
//
// THESE ARE GAME CONTENT, NOT APP CHROME, the same as a screen's picture is. The studio's own type stays on the two
// families the tokens name (--sans, --mono; packages/ui/tokens/source.json); nothing outside a game's frame (a HUD
// preview, the player's subtitles and choices) may set one of these. That is why they are not tokens, and why they
// load here - under /games only (../layout.tsx) - and not in the root layout: every other route pays nothing for them.
//
// `preload: false`: a games page names all eight as variables but a HUD draws in two at a time, so the browser fetches
// only the files a drawn frame uses, when it uses them, instead of preloading sixteen faces on every visit.
import { Caveat, Cinzel, Cormorant_Garamond, Fraunces, IBM_Plex_Sans_Condensed, Libre_Baskerville, Space_Grotesk, Zilla_Slab } from "next/font/google";

const cormorant = Cormorant_Garamond({ subsets: ["latin"], style: ["normal", "italic"], variable: "--gt-hud-cormorant", display: "swap", preload: false });
const fraunces = Fraunces({ subsets: ["latin"], style: ["normal", "italic"], variable: "--gt-hud-fraunces", display: "swap", preload: false });
const baskerville = Libre_Baskerville({ subsets: ["latin"], style: ["normal", "italic"], variable: "--gt-hud-baskerville", display: "swap", preload: false });
const zilla = Zilla_Slab({ subsets: ["latin"], weight: ["400", "600"], variable: "--gt-hud-zilla", display: "swap", preload: false });
const plexCondensed = IBM_Plex_Sans_Condensed({ subsets: ["latin"], weight: ["400", "600"], variable: "--gt-hud-plex-condensed", display: "swap", preload: false });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--gt-hud-space-grotesk", display: "swap", preload: false });
const caveat = Caveat({ subsets: ["latin"], variable: "--gt-hud-caveat", display: "swap", preload: false });
const cinzel = Cinzel({ subsets: ["latin"], variable: "--gt-hud-cinzel", display: "swap", preload: false });

/** The class that declares all eight variables; ../layout.tsx sets it on the games routes' root. */
export const HUD_FONT_CLASS = [cormorant, fraunces, baskerville, zilla, plexCondensed, spaceGrotesk, caveat, cinzel].map((f) => f.variable).join(" ");
