/**
 * MOV-170 / MOV-171 (options lot B): out of combat, a player may end a move on a space held only by allies.
 * World setting `allySpaceOutOfCombat` ("allowed" by default, or "refused" = the "do it anyway" window as before). In a started
 * combat, or with any non-ally on the space, the MOV-51 refusal stands.
 */

import { MODULE_ID } from "../../constants.mjs";
import { combatantFor } from "../../adapter/turn/turn.mjs";
import { areAllies } from "../../adapter/table/factions.mjs";

export const ALLY_SPACE_SETTING = "allySpaceOutOfCombat";
export const ALLY_SPACE_MODES = Object.freeze(["allowed", "refused"]);

export function registerAllySpace() {
  game.settings.register(MODULE_ID, ALLY_SPACE_SETTING, {
    name: `DND5ECOMBAT.Reglage.${ALLY_SPACE_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${ALLY_SPACE_SETTING}.Aide`,
    scope: "world", config: true, type: String, default: "allowed",
    choices: Object.fromEntries(ALLY_SPACE_MODES.map(m => [m, `DND5ECOMBAT.Reglage.${ALLY_SPACE_SETTING}.${m}`]))
  });
}

/**
 * Do these creatures hold the space against `token`'s move? Always when a started combat has the mover in it, when the setting is
 * "refused", or when one of them is not an ally (DAS factions). An empty list holds nothing.
 * @param {TokenDocument} token
 * @param {TokenDocument[]} occupants  What `occupantsAt` found on the destination.
 */
export function holdsSpace(token, occupants) {
  if ( !occupants.length ) return false;
  if ( combatantFor(token.actor) || (game.settings.get(MODULE_ID, ALLY_SPACE_SETTING) !== "allowed") ) return true;
  return !occupants.every(other => areAllies(token, other));
}
