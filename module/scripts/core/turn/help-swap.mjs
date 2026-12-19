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
 * Who the bearer may be offered, and who is shown greyed (a refusal with its reasons, which the bearer's player may force).
 *  - offered: allies within the reach that are able to take part, nearest first;
 *  - greyed: allies beyond the reach but within twice of it (reason `far`), and allies within twice the reach that are Incapacitated (reason
 *    `incapacitated`, with `far` too when beyond the reach): the list stays short, it is never the whole scene.
 * @param {Array<{id: string, ally: boolean, distance: number, incapacitated: boolean, defeated?: boolean}>} creatures  What the GM read, the bearer excluded.
 * @param {number} reach  The rule's distance, in the scene's units.
 * @returns {{offered: string[], greyed: Array<{id: string, reasons: string[]}>}}  Ids, nearest first.
 */
export function swapCandidates(creatures, reach) {
  const offered = [], greyed = [];
  const sorted = (creatures ?? []).filter(c => c.ally && !c.defeated && Number.isFinite(c.distance)).sort((a, b) => a.distance - b.distance);
  for ( const c of sorted ) {
    const far = c.distance > reach + 1e-6;
    if ( c.distance > (2 * reach) + 1e-6 ) continue;
    const reasons = [...(far ? ["far"] : []), ...(c.incapacitated ? ["incapacitated"] : [])];
    if ( reasons.length ) greyed.push({ id: c.id, reasons });
    else offered.push(c.id);
  }
  return { offered, greyed };
}

/**
 * What the GM does with the bearer's pick, from the lists it computed ITSELF: an id the GM did not list is never taken from the client.
 * @param {{offered: string[], greyed: Array<{id: string, reasons: string[]}>}} lists
 * @returns {{swap: string, forced?: string[]}|{skip: "none"|"notOffered"}}  `forced`: the reasons of a greyed pick (the bearer must still insist).
 */
export function swapPick(lists, picked) {
  if ( !picked || (picked === "none") ) return { skip: "none" };
  if ( lists.offered.includes(picked) ) return { swap: picked };
  const grey = lists.greyed.find(g => g.id === picked);
  return grey ? { swap: picked, forced: grey.reasons } : { skip: "notOffered" };
}

/**
 * Does the final check, made after the ally answered, still allow the swap? It accepts what was offered and exactly what was forced, nothing more.
 * @param {{offered: string[], greyed: Array<{id: string, reasons: string[]}>}} now  The lists the GM computes again.
 * @param {string} id
 * @param {string[]} forced  The reasons the bearer forced (empty: nothing was forced).
 */
export function swapStillAllowed(now, id, forced=[]) {
  if ( now.offered.includes(id) ) return true;
  const grey = now.greyed.find(g => g.id === id);
  return !!grey && grey.reasons.every(r => forced.includes(r));
}

/**
 * Who answers for the ally (the window of `afterItem`, reused). An Incapacitated ally cannot consent: when it is forced, the GM answers for it.
 * @param {{incapacitated: boolean, controller: "player"|"gm"|"absent"}} ally
 * @param {{forced?: boolean}} [options]
 * @returns {{ask: "player"|"gm", gmForIncapacitated?: boolean}|{skip: "incapacitated"|"absent"}}
 */
export function swapAllyPlan({ incapacitated, controller }, { forced=false }={}) {
  if ( incapacitated && forced ) return (controller === "absent") ? { skip: "absent" } : { ask: "gm", gmForIncapacitated: true };
  const plan = allyPlan({ recipient: true, inCombat: true, hasReaction: true, blocked: incapacitated, controller });
  return plan.skip ? { skip: (plan.skip === "noReaction") ? "incapacitated" : plan.skip } : plan;
}

/**
 * Is the pick itself the ally's consent? When the same person answers for the bearer and for the ally (one player owning both, or the GM for two
 * creatures nobody plays), asking him a second time would be asking him the same thing twice. `userId`: who answers (null: the GM).
 */
export function pickIsConsent(bearerUserId, allyUserId) {
  return (bearerUserId ?? null) === (allyUserId ?? null);
}
