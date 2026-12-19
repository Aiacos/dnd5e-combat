/**
 * The reach of the Help action on an attack (content key `helpReach`, Heroes of Faerûn lot F6, brick B1): "when you take the Help action to
 * distract a creature for an ally's attack, the creature can be 30 feet away instead of within 5 feet, if it can see or hear you".
 * The base rule is the Help item's own range (touch, content/actions.mjs); a feature that carries `helpReach` widens it for the actions that
 * count as Help (the Help item, an activity that declares `basicActions`), and nothing else (the Help given to an ability check keeps its own range).
 *
 *   helpReach: { value: number, units: string, perceived?: true }
 *     perceived: beyond touch, the distracted creature must see or hear the helper; a creature that does neither is out of reach (a refusal
 *                with its reason, which the table can force). Whether it does is unknown (no canvas): it does not refuse.
 *
 * Pure: no dependency on Foundry.
 */

import { isObject } from "../content/shared.mjs";

const KEYS = Object.freeze(["value", "units", "perceived"]);

/** The errors of a `helpReach` value. Empty = valid. */
export function validateHelpReach(value, at="") {
  const p = `${at}helpReach`;
  if ( !isObject(value) ) return [`${p}: { value, units, perceived? }`];
  const errors = [];
  for ( const key of Object.keys(value) ) if ( !KEYS.includes(key) ) errors.push(`${p}.${key}: unknown key (${KEYS.join(", ")})`);
  if ( !(Number.isFinite(value.value) && (value.value > 0)) ) errors.push(`${p}.value: a positive number`);
  if ( (typeof value.units !== "string") || !value.units ) errors.push(`${p}.units: a unit (ft, m…)`);
  if ( ("perceived" in value) && (value.perceived !== true) ) errors.push(`${p}.perceived: true or absent`);
  return errors;
}

/**
 * The widest of the reaches an actor's features give. `measure` turns one reach into a comparable length (feet).
 * @param {Array<{value: number, units: string, perceived?: boolean}>} reaches
 * @param {(reach: object) => number} measure
 * @returns {object|null}
 */
export function widestHelpReach(reaches, measure) {
  let best = null;
  for ( const reach of reaches ?? [] ) if ( !best || (measure(reach) > measure(best)) ) best = reach;
  return best;
}

/**
 * Does the distracted creature perceive the helper? Not when it neither sees nor hears him; a sense that cannot be told (null: no canvas)
 * never makes it imperceptible.
 * @param {boolean|null} sees   Whether it sees the helper.
 * @param {boolean|null} hears  Whether it hears the helper.
 */
export function perceivesHelper(sees, hears) {
  return !((sees === false) && (hears === false));
}

/**
 * Is a target at this distance out of the reach the helper's feature gives, because it does not perceive him? Only beyond touch, and only
 * for a reach that asks to be perceived.
 * @param {{perceived?: boolean}|null} reach
 * @param {boolean} beyondTouch
 * @param {boolean} perceives
 */
export function unperceivedBeyondTouch(reach, beyondTouch, perceives) {
  return !!reach?.perceived && beyondTouch && !perceives;
}
