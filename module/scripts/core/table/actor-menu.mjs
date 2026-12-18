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
 * MNU-10 to MNU-12: does this right-click on a token open the engine's menu? Ctrl, Alt or Meta never do. On an actor's token with
 * "Menu only with Shift" on, Shift must be held; everywhere else (setting off, another token), Shift must not be (the core's
 * Shift + right-click stays the core's).
 * @param {{ shiftKey?: boolean, ctrlKey?: boolean, altKey?: boolean, metaKey?: boolean }} keys  the right-click's modifier keys
 * @param {{ actor?: boolean, shiftOnly?: boolean }} context  `actor`: the token has an actor's menu; `shiftOnly`: the user's setting
 */
export function opensMenu({ shiftKey=false, ctrlKey=false, altKey=false, metaKey=false }={}, { actor=false, shiftOnly=false }={}) {
  if ( ctrlKey || altKey || metaKey ) return false;
  return (actor && shiftOnly) ? shiftKey : !shiftKey;
}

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
