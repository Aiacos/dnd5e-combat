/**
 * The swap of places a Help action allows (content key `helpSwap`, Heroes of Faerûn lot F6, brick B2): "when you take the Help action, you can swap
 * places with a willing ally within 5 feet; this movement does not provoke opportunity attacks" (Duo, Emerald Enclave Fledgling).
 *
 *   helpSwap: { within: number, units: string }
 *     within  how far the ally may be, in `units`, measured by the Core (3D)
 *
 * The offer is made when the bearer takes the Help action on an enemy (the mark is laid) and costs nothing more than that action: no use, no
 * Reaction, no movement. The GM reads the scene and decides who is asked and what is allowed (adapter/turn/help-swap.mjs, runtime/turn/help-swap.mjs);
 * the ally's consent goes through the ally window of `afterItem` (core/items/ally-reaction.mjs). Pure: no dependency on Foundry.
 */

import { isObject } from "../content/shared.mjs";
import { allyPlan } from "../items/ally-reaction.mjs";

const KEYS = Object.freeze(["within", "units"]);

/** The errors of a `helpSwap` value. Empty = valid. */
export function validateHelpSwap(value, at="") {
  const p = `${at}helpSwap`;
  if ( !isObject(value) ) return [`${p}: { within, units }`];
  const errors = [];
  for ( const key of Object.keys(value) ) if ( !KEYS.includes(key) ) errors.push(`${p}.${key}: unknown key (${KEYS.join(", ")})`);
  if ( !(Number.isFinite(value.within) && (value.within > 0)) ) errors.push(`${p}.within: a positive number`);
  if ( (typeof value.units !== "string") || !value.units ) errors.push(`${p}.units: a unit (ft, m…)`);
  return errors;
}

/**
 * The allies the bearer may be offered, nearest first.
 * @param {Array<{id: string, ally: boolean, distance: number, incapacitated: boolean, defeated?: boolean}>} creatures  What the GM read, the bearer excluded.
 * @param {number} reach  The rule's distance, in the scene's units.
 * @returns {string[]}  Ids.
 */
export function swapCandidates(creatures, reach) {
  return (creatures ?? [])
    .filter(c => c.ally && !c.defeated && !c.incapacitated && Number.isFinite(c.distance) && (c.distance <= reach + 1e-6))
    .sort((a, b) => a.distance - b.distance)
    .map(c => c.id);
}

/**
 * What the GM does with the bearer's pick, from the list it computed ITSELF: an id the GM did not offer is never taken from the client.
 * @returns {{swap: string}|{skip: "none"|"notOffered"}}
 */
export function swapPick(offered, picked) {
  if ( !picked || (picked === "none") ) return { skip: "none" };
  return offered.includes(picked) ? { swap: picked } : { skip: "notOffered" };
}

/**
 * Who answers for the ally (the window of `afterItem`, reused): the Reaction is not what is asked here, so only the ally's state and who decides count.
 * @param {{incapacitated: boolean, controller: "player"|"gm"|"absent"}} ally
 * @returns {{ask: "player"|"gm"}|{skip: "incapacitated"|"absent"}}
 */
export function swapAllyPlan({ incapacitated, controller }) {
  const plan = allyPlan({ recipient: true, inCombat: true, hasReaction: true, blocked: incapacitated, controller });
  return plan.skip ? { skip: (plan.skip === "noReaction") ? "incapacitated" : plan.skip } : plan;
}
