/**
 * The ally Reaction window of `afterItem` (rule key `ally`, Heroes of Faerun lot F4, step 3): right after the bearer's own offer was used
 * (Shadow of the New Moon), the creature that received the Bardic Inspiration die may use ITS Reaction to turn Invisible and teleport.
 *
 *   ally: { activity, teleport: { distance, units }, ends }
 *     activity  the offered activity (among the rule's offers) that opens the window once used
 *     teleport  how far the ally may teleport
 *     ends      when the Invisible placed on the ally ends: "bearerTurnStart" | "bearerTurnEnd" (the ally is the bearer of the effect)
 *
 * Pure decisions; the GM reads the scene (adapter/items/ally-reaction.mjs) and runs the window (runtime/items/ally-reaction.mjs).
 */

import { isId, isObject } from "../content/shared.mjs";

export const ALLY_ENDS = Object.freeze(["bearerTurnStart", "bearerTurnEnd"]);
export const ALLY_UNITS = Object.freeze(["ft", "m"]);

/** The errors of an `ally` value inside a rule whose offers are `offers`. Empty = valid. */
export function validateAlly(value, offers, at="") {
  if ( !isObject(value) ) return [`${at}ally: { activity, teleport: { distance, units }, ends }`];
  const errors = [];
  for ( const key of Object.keys(value) ) if ( !["activity", "teleport", "ends"].includes(key) ) errors.push(`${at}ally.${key}: unknown key`);
  if ( !isId(value.activity) || !isObject(offers) || !(value.activity in offers) ) errors.push(`${at}ally.activity: an activity id among the offers`);
  const t = value.teleport;
  if ( !isObject(t) || !(Number(t.distance) > 0) || !ALLY_UNITS.includes(t.units) ) errors.push(`${at}ally.teleport: { distance > 0, units: ${ALLY_UNITS.join("|")} }`);
  if ( !ALLY_ENDS.includes(value.ends) ) errors.push(`${at}ally.ends: ${ALLY_ENDS.join(" | ")}`);
  return errors;
}

/**
 * What the GM does with the ally's window, from what it read itself (never from the bearer's client).
 * @param {{recipient: boolean, inCombat: boolean, hasReaction: boolean, blocked: boolean, controller: "player"|"gm"|"absent"}} state
 *   recipient: the creature really received the die; controller: who decides for it ("absent": a player owns it and is not connected).
 * @returns {{ask: "player"|"gm"}|{skip: "notRecipient"|"noCombat"|"noReaction"|"absent"}}
 */
export function allyPlan({ recipient, inCombat, hasReaction, blocked, controller }) {
  if ( !recipient ) return { skip: "notRecipient" };
  if ( !inCombat ) return { skip: "noCombat" };
  if ( blocked || !hasReaction ) return { skip: "noReaction" };
  if ( controller === "absent" ) return { skip: "absent" };
  return { ask: controller === "player" ? "player" : "gm" };
}

/**
 * Is the destination the ally's client returned acceptable? A destination the player forced ("do it anyway", the table and the GM were told by
 * the window itself) is honoured; any other is held to the rule: within the distance, on a free space.
 * @param {{distance: number, limit: number, occupied: boolean, forced: boolean}} d  Distance and limit in the same unit.
 * @returns {"ok"|"forced"|"far"|"occupied"}
 */
export function destinationVerdict({ distance, limit, occupied, forced }) {
  if ( forced ) return "forced";
  if ( distance > limit + 1e-6 ) return "far";
  if ( occupied ) return "occupied";
  return "ok";
}
