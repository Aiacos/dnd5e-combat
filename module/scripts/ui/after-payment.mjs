/**
 * #532: what a use still asks on this client once it is paid — read by runtime/spells/former-concentration.mjs, which keeps the
 * Concentration the use replaces until it is applied (runtime/ reads no interface setting: the reader is given at registration).
 */

import { selfTeleportOf } from "../runtime/engine/actions.mjs";
import { attackGoesAlone } from "../runtime/engine/auto-roll.mjs";
import { damageFlow } from "../runtime/engine/flow.mjs";
import { setting } from "./pointer.mjs";

/**
 * Does dnd5e's roll window open for the roll this use chains (attack, damage, healing)? The automatic roll table decides (#455), read
 * as `onPreRollAttack` / `onPreRollDamage` read it (ui/pointer-offers.mjs).
 */
function rollWindowShown(activity) {
  if ( activity.type === "attack" ) return !attackGoesAlone(activity.actor);
  if ( (activity.type === "damage") || (activity.type === "heal") ) return damageFlow({ playerAuthor: !game.user.isGM }).click === true;
  return false;
}

/**
 * @param {Activity} activity
 * @param {object} usageConfig
 * @returns {{teleports: boolean, rollWindow: boolean}}
 */
export function asksAfterPayment(activity, usageConfig) {
  // A caller that chains by itself (connector, scenarios): nothing is asked.
  if ( !activity || (usageConfig?.subsequentActions === false) ) return { teleports: false, rollWindow: false };
  const teleport = setting("teleportPlanning") ? selfTeleportOf(activity) : null;
  return { teleports: !!teleport && !teleport.after, rollWindow: rollWindowShown(activity) };
}
