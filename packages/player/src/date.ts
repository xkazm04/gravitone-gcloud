// The date scene (spark dating-sim WP-D): a heart game's live screen and its ending card, drawn by ../components/GamePlayer.tsx
// when mechanics `heart` is on; the pure parts for whoever plays or tests one.
export { DateScene, type DateSceneProps } from "./date/DateScene.tsx";
export { askChoice, beatsOf, endingKind, leavingSets, reactionOf, retryPlay, warmthWith, type Reaction } from "./date/heart.ts";
export { askShown, leaving, type Said } from "./date/said.ts";
export { answered, openTalk, type DateRow, type DateTalk } from "./date/talk.ts";
