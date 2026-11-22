// A small game of the fixture universe, authored for /games (spark games S2 WP4): 8 screens, one merge, one flag, three
// endings, two roles and the narrator. It is not The Lantern Quarter and carries none of its figures; it stands in
// until that game's know-how record is committed, and beside it after. Two screens hold a drawn variant and one line a
// take, each a sha whose bytes are not on this side - the absent-picture state is the one the fixture draws.
import type { Game, Line, Screen } from "@gt/domain/game";

const AT = "2026-11-22T09:00:00.000Z";
const SHA_A = "3f1c0c5e9d2b47a18e6f0b9a2c4d6e8f1a3b5c7d9e0f2a4b6c8d0e1f3a5b7c9d";
const SHA_B = "7a9b1c3d5e7f9a0b2c4d6e8f0a1b3c5d7e9f1a2b4c6d8e0f2a3b5c7d9e1f3a4b";
const SHA_T = "c2e4f6a8b0d1e3f5a7b9c1d3e5f7a9b0c2d4e6f8a0b1c3d5e7f9a1b3c5d7e9f0";

const line = (id: string, roleId: string, text: string, direction?: string): Line => ({ id, roleId, text, ...(direction === undefined ? {} : { direction }), takes: [] });

const screen = (s: Omit<Screen, "lines" | "choices" | "roleIds"> & Partial<Pick<Screen, "lines" | "choices" | "roleIds">>): Screen => ({ roleIds: [], lines: [], choices: [], ...s });

export const FIXTURE_GAME: Game = {
  slug: "the-tide-clock",
  title: "The Tide Clock",
  concepts: [
    {
      id: "c-1",
      title: "The Tide Clock",
      premise: "A lighthouse keeper's apprentice finds the clock that keeps the tide is running slow, and the keeper knows.",
      look: "Gouache on rough paper, slate blues and lamp amber, a 1930s coast, wide lens, rain in every frame.",
      roles: [{ name: "Wren", card: "Fifteen, oilskin coat, a lamp-burn on one hand." }],
      picked: true,
    },
  ],
  start: "s-1",
  flags: [{ name: "told_keeper", type: "bool", initial: false }],
  roles: [
    { id: "wren", name: "Wren", card: "Fifteen, thin, cropped dark hair, an oilskin coat too long in the sleeves, a lamp-burn scar on the left hand." },
    { id: "keeper", name: "Old Amos", card: "Seventy, broad, white beard cut square, a navy wool jumper darned at the elbows, round brass spectacles." },
  ],
  locations: [
    { id: "lamp-room", name: "The lamp room", card: "The top of the lighthouse: the great lens, brass rails, rain on the glass all round." },
    { id: "clock-cellar", name: "The clock cellar", card: "A stone cellar under the lighthouse, a tide clock the size of a door, its weights on chains." },
  ],
  screens: [
    screen({
      id: "s-1",
      title: "The slow hand",
      happens: "Wren winds the tide clock at dusk and sees the tide hand a full hour behind the water at the window.",
      locationId: "clock-cellar",
      roleIds: ["wren"],
      lines: [{ ...line("l1a", "narrator", "The clock had kept the tide for ninety years."), takes: [{ id: "t-1", blobSha: SHA_T, voiceId: "JBFqnCBsd6RMkjVDRZzb", chars: 45, at: AT }] }, line("l1b", "wren", "That's not right. That's an hour out.", "under her breath")],
      choices: [
        { id: "c1", label: "Tell Amos", to: "s-2", sets: [{ flag: "told_keeper", op: "set", value: true }] },
        { id: "c2", label: "Keep it to yourself", to: "s-3" },
      ],
      image: { variants: [{ id: "v1", blobSha: SHA_A, prompt: "Image 1 is The clock cellar.", refs: ["plate:clock-cellar", "sheet:wren"], at: AT }] },
    }),
    screen({
      id: "s-2",
      title: "Amos already knows",
      happens: "Amos does not look up from his chart. He has marked the drift every night for a month.",
      locationId: "lamp-room",
      roleIds: ["keeper", "wren"],
      lines: [line("l2a", "keeper", "Thirty-one nights. I count them so I don't have to say them."), line("l2b", "wren", "Then why haven't you fixed it?")],
      choices: [{ id: "c3", label: "Go down together", to: "s-4" }],
      image: { variants: [{ id: "v1", blobSha: SHA_B, prompt: "Image 1 is The lamp room.", refs: ["plate:lamp-room", "sheet:keeper", "sheet:wren"], at: AT }], picked: "v1" },
    }),
    screen({
      id: "s-3",
      title: "Alone with the weights",
      happens: "Wren climbs into the clock case with a lamp and finds a weight chain filed half through.",
      locationId: "clock-cellar",
      roleIds: ["wren"],
      lines: [line("l3a", "wren", "Somebody wanted it slow.")],
      choices: [{ id: "c4", label: "Take the chain to Amos", to: "s-4" }],
    }),
    screen({
      id: "s-4",
      title: "The filed chain",
      happens: "In the cellar the two of them hold the chain to the lamp. The file marks are fresh.",
      locationId: "clock-cellar",
      roleIds: ["keeper", "wren"],
      lines: [line("l4a", "keeper", "If the clock is slow, the boats come in on a tide that isn't there."), line("l4b", "narrator", "Outside, the first boat's lamp rounded the point.")],
      choices: [
        { id: "c5", label: "Ring the warning bell", to: "s-5" },
        { id: "c6", label: "Set the clock right, now", to: "s-6" },
        { id: "c7", label: "Ask who has the other key", to: "s-7", when: { flag: "told_keeper", op: "eq", value: true } },
      ],
    }),
    screen({ id: "s-5", title: "The bell", happens: "The bell turns the boat back to sea. Nobody thanks a lighthouse for a night that did not happen.", locationId: "lamp-room", roleIds: ["wren"], lines: [line("l5a", "narrator", "The boat waited out the night beyond the bar.")], ending: { kind: "neutral", name: "A night that did not happen" } }),
    screen({ id: "s-6", title: "Wrong by an hour", happens: "Wren drags the hand forward; the boat comes in on the true tide and grounds clear of the rocks.", locationId: "clock-cellar", roleIds: ["wren", "keeper"], lines: [line("l6a", "keeper", "You trusted the water over the clock. Good.")], ending: { kind: "good", name: "The true tide" } }),
    screen({
      id: "s-7",
      title: "The other key",
      happens: "Amos takes a second key from his collar. It is the only other one, and it was in his own hand.",
      locationId: "lamp-room",
      roleIds: ["keeper", "wren"],
      lines: [line("l7a", "keeper", "I filed it. The boat they're waiting for carries the men who'll pull this light down.", "quietly")],
      choices: [{ id: "c8", label: "Let it stand", to: "s-8" }],
    }),
    screen({ id: "s-8", title: "Dark water", happens: "The boat runs aground on the bar. The light burns on, and Wren keeps the chain.", locationId: "lamp-room", roleIds: ["wren"], lines: [line("l8a", "narrator", "The light burned on. Wren kept the chain.")], ending: { kind: "bad", name: "Dark water" } }),
  ],
  createdAt: AT,
  updatedAt: AT,
};
