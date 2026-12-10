import type { Game, Screen } from "./game.ts";
import { commonWords, secretTokens, tokenIn, type SecretToken } from "./gameSecretTokens.ts";

// A SEALED SECRET IN OPEN TEXT, for ./gameValidate.ts (spark sphinx-gravitone-crossfire WP5, 2026-12-10). A heart secret
// (`secret: true`) reaches the model only once its `revealWhen` holds (lib/games/live.ts factsFor) - and the model reads
// every screen, fact, goal and card it is shown. A distinctive token of a sealed secret (./gameSecretTokens.ts: its
// numbers, spoken or not, and its names) standing in any of that text is the secret leaked by the author:
//
//   secret-in-open-text  one per token and place: a screen's title, happens, lines and their directions, choices and
//                        their closed notes, ending name, live goal and plain live facts; the world's tone and
//                        limits; every role's card and heart (wants, values, dislikes); every place's
//                        name and card; the heart values' names and meanings; the picked concept's title, premise, look
//                        and role cards.
//
// A DEFECT, NOT A WARNING, as heart-flag-shown is: a hidden thing reaching the player does not leave the game "playing as
// written, only plainer" (WARNING_KINDS); it breaks the one thing the secret is for. Every screen counts, an ending after
// the ask's `yes` included: the ask's verdict is not the secret's `revealWhen`, so the secret may still be sealed there.
// A name the player legitimately knows (the premise's heiress) is still reported: the finding names the token and the
// place, and the author decides - usually by writing the secret without it ("the heiress is in room 614"), since what is
// secret is the room, not the name. Secrets themselves, the role's other secrets and live facts marked `secret` are sealed
// text, never scanned. Linear in secrets x tokens x places.

type Hit = { readonly kind: "secret-in-open-text"; readonly screenId?: string; readonly at?: string; readonly message: string };
type Emit = (screen: number, f: Hit) => void;
/** One piece of text the model or the player sees: the screen it sits on (-1 for none), its path, the words. */
type Place = { readonly screen: number; readonly at: string; readonly text: string };

function screenPlaces(s: Screen, i: number): readonly Place[] {
  const p = (at: string, text: string | undefined): Place[] => (text === undefined ? [] : [{ screen: i, at, text }]);
  return [
    ...p("title", s.title),
    ...p("happens", s.happens),
    ...s.lines.flatMap((l) => [...p(`lines[${l.id}].text`, l.text), ...p(`lines[${l.id}].direction`, l.direction)]),
    ...s.choices.flatMap((c) => [...p(`choices[${c.id}].label`, c.label), ...p(`choices[${c.id}].closedNote`, c.closedNote)]),
    ...p("ending.name", s.ending?.name),
    ...p("live.goal", s.live?.goal),
    ...(s.live?.facts ?? []).flatMap((f, n) => (f.secret === true ? [] : p(`live.facts[${n}].text`, f.text))),
  ];
}

/** Every piece of open text in the game, screens first in their order. */
export function openTexts(g: Game): readonly Place[] {
  const p = (at: string, text: string | undefined): Place[] => (text === undefined ? [] : [{ screen: -1, at, text }]);
  const picked = g.concepts.find((c) => c.picked === true);
  return [
    ...g.screens.flatMap(screenPlaces),
    ...p("world.tone", g.world?.tone),
    ...(g.world?.limits ?? []).flatMap((l, n) => p(`world.limits[${n}]`, l)),
    ...g.roles.flatMap((r) => [
      ...p(`roles[${r.id}].card`, r.card),
      ...p(`roles[${r.id}].heart.wants`, r.heart?.wants),
      ...(r.heart?.values ?? []).flatMap((v, n) => p(`roles[${r.id}].heart.values[${n}]`, v)),
      ...(r.heart?.dislikes ?? []).flatMap((v, n) => p(`roles[${r.id}].heart.dislikes[${n}]`, v)),
    ]),
    ...g.locations.flatMap((l) => [...p(`locations[${l.id}].name`, l.name), ...p(`locations[${l.id}].card`, l.card)]),
    ...(g.mechanics?.heart?.values ?? []).flatMap((v) => [...p(`mechanics.heart.values[${v.id}].name`, v.name), ...p(`mechanics.heart.values[${v.id}].what`, v.what)]),
    ...(picked === undefined
      ? []
      : [
          ...p(`concepts[${picked.id}].title`, picked.title),
          ...p(`concepts[${picked.id}].premise`, picked.premise),
          ...p(`concepts[${picked.id}].look`, picked.look),
          ...picked.roles.flatMap((r, n) => p(`concepts[${picked.id}].roles[${n}].card`, r.card)),
        ]),
  ];
}

/** Each sealed heart secret's distinctive tokens: whose, which (1-based), and the tokens. */
export function sealedTokens(g: Game): readonly { readonly roleId: string; readonly n: number; readonly tokens: readonly SecretToken[] }[] {
  const common = commonWords([...g.roles.map((r) => r.name), ...g.locations.map((l) => l.name)]);
  return g.roles.flatMap((r) => (r.heart?.secrets ?? []).flatMap((f, i) => (f.secret === true ? [{ roleId: r.id, n: i + 1, tokens: secretTokens(f.text, common) }] : [])));
}

export function secretFindings(g: Game, emit: Emit): void {
  const sealed = sealedTokens(g).filter((s) => s.tokens.length > 0);
  if (sealed.length === 0) return;
  const said = new Set<string>();
  for (const place of openTexts(g)) {
    const s = place.screen < 0 ? undefined : g.screens[place.screen];
    for (const secret of sealed)
      for (const t of secret.tokens) {
        const key = `${place.screen}|${place.at}|${t.kind}:${t.text.toLowerCase()}`;
        if (said.has(key) || !tokenIn(t, place.text)) continue;
        said.add(key);
        const where = s === undefined ? place.at : `${s.id}'s ${place.at}`;
        emit(place.screen, {
          kind: "secret-in-open-text",
          ...(s === undefined ? {} : { screenId: s.id }),
          at: place.at,
          message: `"${t.text}", from ${secret.roleId}'s sealed secret ${secret.n}, is in ${where}.`,
        });
      }
  }
}
