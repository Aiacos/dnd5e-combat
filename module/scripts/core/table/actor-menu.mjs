/**
 * The context menu of actors (issue #460, spec MNU): which tokens it concerns and which right-click opens it. Pure: no Foundry.
 */

/** The actor types whose tokens have an actor's menu: player characters and non-player characters. */
export const ACTOR_MENU_TYPES = Object.freeze(["character", "npc"]);

/**
 * MNU-01: is this token's menu an actor's menu? A player character or an NPC that is neither an object (piloted object, group,
 * encounter, trap) nor dead. Every other token (a container, a trap, a corpse…) keeps the menu it had.
 * @param {{ actorType?: string, object?: boolean, dead?: boolean }} token
 */
export function isActorMenuToken({ actorType, object=false, dead=false }={}) {
  return ACTOR_MENU_TYPES.includes(actorType) && !object && !dead;
}

/**
 * MNU-10: the gestures that may open an actor's menu, the first being the default. "hud" opens it as "right" does, and gives the middle
 * click to Foundry's Token HUD (MNU-17).
 */
export const MENU_GESTURES = Object.freeze(["right", "shift", "middle", "hud"]);

/** MNU-10: a stored gesture, or the default when it is not one of them. */
export const menuGestureOf = value => (MENU_GESTURES.includes(value) ? value : MENU_GESTURES[0]);

/**
 * MNU-10 to MNU-14: does this press on a token open the engine's menu? Ctrl, Alt or Meta never do. On an actor's token, the
 * user's gesture decides: a plain right-click ("right", "hud"), Shift + right-click ("shift"), a plain middle click ("middle").
 * Everywhere else (another token), a plain right-click, whatever the gesture (the core's Shift + right-click stays the core's).
 * @param {{ button?: number, shiftKey?: boolean, ctrlKey?: boolean, altKey?: boolean, metaKey?: boolean }} keys  the press: its
 *   button (0 left, 1 middle, 2 right) and its modifier keys
 * @param {{ actor?: boolean, gesture?: string }} context  `actor`: the token has an actor's menu; `gesture`: the user's setting
 */
export function opensMenu({ button=2, shiftKey=false, ctrlKey=false, altKey=false, metaKey=false }={}, { actor=false, gesture="right" }={}) {
  if ( ctrlKey || altKey || metaKey ) return false;
  const chosen = actor ? menuGestureOf(gesture) : "right";
  if ( chosen === "middle" ) return (button === 1) && !shiftKey;
  return (button === 2) && (shiftKey === (chosen === "shift"));
}

/** MNU-11, MNU-14: with this gesture, is a plain right-click on an actor's token left to Foundry? */
export const leavesRightClick = gesture => ["shift", "middle"].includes(menuGestureOf(gesture));

/** MNU-17: does this press open Foundry's Token HUD? A plain middle click, for a user who chose it. */
export const opensTokenHud = ({ button=2, shiftKey=false, ctrlKey=false, altKey=false, metaKey=false }={}, gesture="right") =>
  (menuGestureOf(gesture) === "hud") && (button === 1) && !shiftKey && !ctrlKey && !altKey && !metaKey;

/** MNU-15: the gesture a user gets from the former box "Menu only with Shift" — only when they never chose one; else null. */
export const gestureFromFormerBox = ({ formerOn=false, chosen=false }={}) => ((formerOn === true) && !chosen ? "shift" : null);

/** MNU-16: does the settings window warn against this gesture? */
export const gestureWarned = gesture => menuGestureOf(gesture) === "shift";

/**
 * MNU-13: does this key event change what an open menu shows? Only a Shift key that is pressed or released now: the auto-repeat
 * of a Shift held since the right-click that opened the menu changes nothing.
 * @param {{ key?: string, repeat?: boolean }} event
 */
export const menuShiftEvent = ({ key, repeat=false }={}) => (key === "Shift") && !repeat;

/** What makes two menu entries the same entry: their icon and their text. */
const entryKey = ({ icon, label }) => `${icon}|${label}`;

/**
 * MNU-20: which entries of a token's menu are offensive — exactly those the menu hides on a creature that is not hostile (§16.44),
 * found by comparing the full list with the calm one. An entry that says it (`offensive: true` or `false`) is taken at its word;
 * the hint line never is.
 * @param {{ icon: string, label: string, hint?: boolean, offensive?: boolean }[]} entries  the menu's entries, offensive ones included
 * @param {{ icon: string, label: string }[]} calm  the entries of the same menu with the offensive ones hidden
 * @returns {boolean[]} one flag per entry
 */
export function offensiveFlags(entries, calm) {
  const quiet = new Set(calm.map(entryKey));
  return entries.map(e => (e.hint ? false : (typeof e.offensive === "boolean") ? e.offensive : !quiet.has(entryKey(e))));
}

/**
 * MNU-60, MNU-63, MNU-65 (#470): does this right-click open the engine's menu of a cell or a door with no token in hand? Only for
 * the GM (a player with no token gets nothing new), with the select tool of the token layer, on a plain click (Ctrl and Alt on a
 * door stay the core's quick lock, Shift stays the core's). Two or more selected tokens count as no token in hand.
 * @param {{ isGM?: boolean, hasToken?: boolean, selecting?: boolean, button?: number, shiftKey?: boolean, ctrlKey?: boolean,
 *   altKey?: boolean, metaKey?: boolean }} context
 */
export const opensPlaceMenuWithoutToken = ({ isGM=false, hasToken=false, selecting=false, button=2, shiftKey=false, ctrlKey=false,
  altKey=false, metaKey=false }={}) => isGM && !hasToken && selecting && (button === 2) && !shiftKey && !ctrlKey && !altKey && !metaKey;

/**
 * MNU-66, MNU-68, MNU-70 (#470): does this right-click on a token open the engine's menu of that token with no token selected? Only
 * for the GM, with the select tool and no token selected at all (one or several: `selected`, the click is as before), never while Foundry places a region or a creature (`placement`: the click is the placement's), on the right-click that opens this token's menu for them (`opensMenu`: their gesture on an
 * actor's token, a plain right-click on any other). The middle click keeps its own path (MNU-14); Ctrl, Alt, Meta stay the core's.
 * @param {{ isGM?: boolean, selected?: number, placement?: boolean, selecting?: boolean, actor?: boolean, gesture?: string }} context
 * @param {{ button?: number, shiftKey?: boolean, ctrlKey?: boolean, altKey?: boolean, metaKey?: boolean }} keys  the press
 */
export const opensTokenMenuWithoutToken = ({ isGM=false, selected=0, placement=false, selecting=false, actor=false,
  gesture="right" }={}, keys={}) =>
  isGM && !selected && !placement && selecting && ((keys.button ?? 2) === 2) && opensMenu(keys, { actor, gesture });
