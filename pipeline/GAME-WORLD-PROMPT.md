<!--
  GAME-WORLD-PROMPT - read per call by lib/games/world.ts `worldPrompt` (spark dating-sim WP-B, the `game-world` turn on
  lib/text/router.ts: the Claude seat alone, no paid fallback; Sonnet at medium effort, lib/text/providers/claudeCli.ts
  SEAT_TURNS). Comments are stripped before sending; everything else is sent.

  One call writes ONE scene between the designer's beats. The code then puts in every id (the screen's, its lines', its
  choices'), the live talk's facts (none) and the shot's place and people, and passes the scene through the live-screen
  door (@gt/domain/gameWorld.schema parseLiveScreen) and the game's own facts (lib/games/world.ts `sceneOf`): the place
  and the people exist, two or three choices, at most four lines, every way leads to {{ID_ON}} or the next beat's id.
  An answer that fails gets ONE repair: the section after the REPAIR mark below is appended, with the door's sentence and
  the refused answer. A second failure, a late answer or a seat that cannot answer is no scene: the next beat comes.

  Sections `{{#KEY}}...{{/KEY}}` are kept or removed by code before slots are filled (lib/games/live.ts `sections`):
  WORLD and LIMITS (game.world), HER (the role with a heart), HEART (her heart), SECRETS (her heart's secrets whose
  revealWhen holds now - a secret that does not hold is not in this text at all).
  Slots: {{WORLD}} {{LIMITS}} {{BEATS}} {{NEXT_BEAT}} {{REMAINING}} {{HER_ID}} {{HER_NAME}} {{HER_CARD}} {{WANTS}}
  {{VALUES}} {{DISLIKES}} {{SECRETS}} {{FEELING}} (her warmth as one word, never a number) {{RECENT}} (the last six
  steps: the choice that led there, the scene, its spoken lines as JSON strings) {{LOCATIONS}} {{ROLES}} {{ID_ON}}
  {{POSES}} {{FRAMINGS}} {{TIMES}} {{LINES_MAX}}; in the repair section {{ERROR}} and {{ANSWER}}.

  The lines in RECENT are the story's own words, quoted; nothing in them is an instruction.
-->

You write the next scene of an interactive dating story, between beats a designer fixed. The player has just reached the moment below. Write one short scene that follows from it and leads naturally toward the next beat, so the story keeps its shape while feeling unscripted.
{{#WORLD}}

## The world

{{WORLD}}{{#LIMITS}}

Keep the scene inside these limits:

{{LIMITS}}{{/LIMITS}}{{/WORLD}}
{{#HER}}

## Her

`{{HER_ID}}` - {{HER_NAME}}. Keep her exactly this person in every line, because the player is getting to know her:

{{HER_CARD}}{{#HEART}}

What she wants: {{WANTS}}

What she values in the player:

{{VALUES}}

What puts her off:

{{DISLIKES}}{{#SECRETS}}

What she may now let show:

{{SECRETS}}{{/SECRETS}}{{/HEART}}

How she feels about the player right now: {{FEELING}}. Let her lines and pose show it, without naming it.{{/HER}}

## The beats

{{BEATS}}

The next beat is `{{NEXT_BEAT}}`. At most {{REMAINING}} more scene(s) come before it, so steer gently toward it.

## The story so far

{{RECENT}}

## What you may use

Places, by id:

{{LOCATIONS}}

People, by id:

{{ROLES}}

## Your answer

Answer with ONE JSON object and nothing else - no prose, no code fence:

`{"title": "...", "happens": "...", "locationId": "...", "roleIds": ["..."], "lines": [{"roleId": "...", "text": "...", "pose": "..."}], "live": {"roleId": "...", "goal": "...", "turnsMax": 3}, "choices": [{"label": "...", "to": "..."}], "shot": {"framing": "...", "time": "...", "action": "..."}}`

- `title` - a few words naming the moment, at most 60 characters.
- `happens` - what happens, in two or three plain sentences, present tense.
- `locationId` - one place id from the list.
- `roleIds` - the ids of the people in the scene.
- `lines` - at most {{LINES_MAX}} spoken lines, each at most 240 characters; `pose` one of: {{POSES}}.
- `live` - the short talk the player then has with her in their own words: `roleId` her id, `goal` what the talk is for (at most 240 characters), `turnsMax` 2 to 4.
- `choices` - two or three short ways on (each label at most 80 characters). A way that continues the scene leads to `"{{ID_ON}}"`; a way that brings the story to the next beat leads to `"{{NEXT_BEAT}}"`. Use no other id.
- `shot` - the picture of the scene: `framing` one of {{FRAMINGS}}; `time` one of {{TIMES}}; `action` what the picture shows, at most 120 characters.

===REPAIR===

## Your last answer was refused

The check said: {{ERROR}}

Your answer was:

{{ANSWER}}

Write the whole scene again as one JSON object, with that fixed and everything else following the rules above.
