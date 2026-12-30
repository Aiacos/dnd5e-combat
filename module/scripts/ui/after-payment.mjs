/**
 * #532: what a use still asks on this client once it is paid — read by runtime/spells/former-concentration.mjs, which keeps the
 * Concentration the use replaces until it is applied (runtime/ reads no interface setting: the reader is given at registration).
 */

import { MODULE_ID } from "../constants.mjs";
import { damageDialogSkipped } from "../core/engine/auto-roll.mjs";
import { isStored } from "../adapter/support/settings-store.mjs";
import { selfTeleportOf } from "../runtime/engine/actions.mjs";
import { setting } from "./pointer.mjs";

/** Does dnd5e's roll window open for the roll this use chains (attack, damage, healing)? As `onPreRollAttack` / `onPreRollDamage` decide. */
function rollWindowShown(activity) {
  if ( activity.type === "attack" ) return !setting("quickRolls");
  if ( (activity.type === "damage") || (activity.type === "heal") ) {
    return !damageDialogSkipped({ quickRolls: setting("quickRolls"), stored: isStored(`${MODULE_ID}.quickRolls`) });
  }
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
