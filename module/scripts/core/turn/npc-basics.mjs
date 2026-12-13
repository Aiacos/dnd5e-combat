/**
 * Who gets the base action items (issue #420, rows TRN-N01 to TRN-N04 of the draft page). Pure.
 *
 * - `provideBasicActions` off: nobody.
 * - A character: all of them, at every moment (as before).
 * - A familiar (§107): the ones that do not attack, on its token's actor (as before).
 * - An NPC: all of them, in the "combat" mode of `npcBasicActions` at a combat moment (a combat starts with it, it joins a
 *   running combat); in the "request" and "combat" modes when the GM asks from its token's menu (moment "request"). "never" (the
 *   default): nothing.
 * - N3 (TRN-N07): what an unlinked NPC token got at a combat moment is marked `"combat"` and taken back when its last combat ends;
 *   what the GM gave on request is marked `"request"` and stays. Nothing else is marked (character, familiar, linked NPC).
 * - A familiar or an NPC only on an actor that belongs to a token: the token actor of an unlinked token, or a linked actor.
 *   The base actor of an unlinked token (Actors directory) is never changed.
 */

/** The values of the world setting `npcBasicActions`, the default first. */
export const NPC_BASICS_MODES = Object.freeze(["never", "request", "combat"]);

/** The moments at which the engine gives base actions. */
export const BASICS_MOMENTS = Object.freeze(["load", "create", "token", "combat", "request"]);

/** The item flag (beside `basicAction`) that says why the engine gave a base action item to an NPC. */
export const BASIC_GIVEN_FLAG = "basicGiven";

/**
 * The mark of the items given now (N3): "combat" (taken back at the end of the combat), "request" (kept) or null (no mark).
 * @param {object} a
 * @param {string} a.type  @param {boolean} a.familiar  @param {boolean} a.isToken  The actor is an unlinked token's.
 * @param {string} a.moment
 * @returns {"combat"|"request"|null}
 */
export function basicsGivenMark({ type, familiar=false, isToken=false, moment }) {
  if ( (type !== "npc") || familiar ) return null;
  if ( moment === "request" ) return "request";
  return ((moment === "combat") && isToken) ? "combat" : null;
}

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
  if ( type !== "npc" ) return null;
  if ( (npcMode === "combat") && (moment === "combat") ) return "all";
  if ( ["request", "combat"].includes(npcMode) && (moment === "request") ) return "all";
  return null;
}
