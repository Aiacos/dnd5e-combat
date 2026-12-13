/**
 * Who gets the base action items (issue #420, rows TRN-N01 to TRN-N04 of the draft page). Pure.
 *
 * - `provideBasicActions` off: nobody.
 * - A character: all of them, at every moment (as before).
 * - A familiar (§107): the ones that do not attack, on its token's actor (as before).
 * - An NPC: all of them, only in the "combat" mode of `npcBasicActions` and only at a combat moment (a combat starts with it,
 *   it joins a running combat). "never" (the default) and "request" give nothing here: "request" is the token-menu entry (N2).
 * - A familiar or an NPC only on an actor that belongs to a token: the token actor of an unlinked token, or a linked actor.
 *   The base actor of an unlinked token (Actors directory) is never changed.
 */

/** The values of the world setting `npcBasicActions`, the default first. */
export const NPC_BASICS_MODES = Object.freeze(["never", "request", "combat"]);

/** The moments at which the engine gives base actions. */
export const BASICS_MOMENTS = Object.freeze(["load", "create", "token", "combat"]);

/**
 * What an actor gets at this moment: "all", "familiar" (no attacks) or null (nothing).
 * @param {object} a
 * @param {boolean} a.enabled      The world setting `provideBasicActions`.
 * @param {string} a.npcMode       The world setting `npcBasicActions` (one of NPC_BASICS_MODES).
 * @param {string} a.type          The actor's type ("character", "npc"…).
 * @param {boolean} a.familiar     The actor is a familiar's.
 * @param {boolean} a.onToken      The actor is a token's actor (unlinked token) or a linked actor.
 * @param {string} a.moment        One of BASICS_MOMENTS.
 * @returns {"all"|"familiar"|null}
 */
export function basicsGrantFor({ enabled, npcMode, type, familiar=false, onToken=false, moment }) {
  if ( !enabled ) return null;
  if ( type === "character" ) return "all";
  if ( !onToken ) return null;
  if ( familiar ) return "familiar";
  if ( (type === "npc") && (npcMode === "combat") && (moment === "combat") ) return "all";
  return null;
}
