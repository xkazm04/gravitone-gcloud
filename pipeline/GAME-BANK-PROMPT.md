<!--
  GAME-BANK-PROMPT - read per call by lib/games/bank.ts `bankPrompt` (spark dating-sim WP-C, the `game-bank-match` turn on
  lib/text/router.ts: the Claude seat alone, no paid fallback). Comments are stripped before sending; everything else is sent.

  Slots, each filled by code:
    {{SHOT}}        the new moment's shot card as JSON (location, roles, pose, framing, time, weather, action)
    {{CANDIDATES}}  up to three filed pictures, each its entry id, its shot card as JSON and the prompt it was drawn from.
                    Every candidate already shares the moment's place, people, framing and time of day (the bank's hard
                    key, @gt/domain/gameBank hardKey); the word rank chose which three.

  The answer passes a door: `match` must be one of the candidates' ids, else it is read as null, and so is anything that
  does not parse or arrives later than 8 s. A null draws a new picture; a wrong yes shows a player a picture of another
  moment, so a doubt is a null.
-->

You decide whether a picture already drawn for an interactive story can stand for a new moment in it, so the story need not draw it again.

## The new moment

{{SHOT}}

## Pictures already drawn

{{CANDIDATES}}

## How to decide

- A picture fits when a player looking at it during the new moment would see that moment: the same people doing the same kind of thing, in the same mood and posture. Small differences in wording do not matter.
- A picture does not fit when what the people are doing differs (talking versus leaving, laughing versus arguing, seated versus walking), when a pose or expression contradicts the moment, or when the picture shows an object or event the moment does not have.
- When more than one fits, name the closest one.
- When unsure, name none.

Answer with JSON only: `{"match": "<entry id>"}` naming one of the ids above, or `{"match": null}`.
