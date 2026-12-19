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
 * What the GM does with the destination the ally's client returned, from the reasons the GM computed ITSELF (too far, occupied, not seen…): the
 * client's own `forced` only says the creature wanted it anyway, it never makes a space valid by itself.
 * @param {{finite: boolean, inScene: boolean, reasons: string[], forced: boolean}} d
 *   finite: both coordinates are numbers; inScene: the point lies inside the scene; reasons: the GM's own list; forced: the client said « use anyway ».
 * @returns {"invalid"|"ok"|"forced"|"refused"}  invalid: never moved, even forced; ok: no reason (a forced flag is then plain); forced: the GM
 *   moves and writes the forced line itself; refused: reasons without a forced flag.
 */
export function destinationVerdict({ finite, inScene, reasons, forced }) {
  if ( !finite || !inScene ) return "invalid";
  if ( !reasons?.length ) return "ok";
  return forced ? "forced" : "refused";
}
