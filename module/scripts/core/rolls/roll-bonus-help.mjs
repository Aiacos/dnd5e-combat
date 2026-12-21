/**
 * Heroes of Faerun F5, brick 4: a `rollBonus` that turns a failed d20 test into a success, paid with the bearer's Reaction, for the
 * bearer or an ally within one of the bearer's auras, while one of the item's effects is on the bearer (Noble Scion, Minor Wish).
 *  - `reaction: true` — the bearer's Reaction is spent; without it (in combat), nothing is offered. With `succeed` only.
 *  - `others.aura: "<identifier>"` — the help reaches as far as that aura of the bearer (its radius as the Core reads it), instead of
 *    `others.range` / `units`.
 *  - `includeSelf: true` — with `others.allies`, the bearer's own roll too.
 *  - `whileEffect: [effect ids]` — offered only while one of these effects of the item is on the bearer.
 * Pure: validation, and the reach of an aura-bound help.
 */

import { isId, isObject } from "../content/shared.mjs";

/** The keys of `others`: a range, or an aura of the bearer. */
export const OTHERS_KEYS = Object.freeze(["range", "units", "allies", "aura"]);

/**
 * Is `others` well formed: `{ range, units, allies? }` or `{ aura, allies? }`?
 * @param {unknown} others
 * @returns {boolean}
 */
export function othersShapeOk(others) {
  if ( !isObject(others) || !Object.keys(others).every(k => OTHERS_KEYS.includes(k)) ) return false;
  if ( ("allies" in others) && (others.allies !== true) ) return false;
  if ( "aura" in others ) return (typeof others.aura === "string") && !!others.aura && !("range" in others) && !("units" in others);
  return (Number(others.range) > 0) && (typeof others.units === "string") && !!others.units;
}

/**
 * Validation of `reaction`, `includeSelf` and `whileEffect` on a `rollBonus` (core/content/extras.mjs).
 * @returns {string[]}
 */
export function helpRuleErrors(rb, at) {
  const errors = [];
  if ( ("reaction" in rb) && !((rb.reaction === true) && (rb.succeed === true)) ) errors.push(`${at}rollBonus.reaction: true, with succeed`);
  if ( ("includeSelf" in rb) && !((rb.includeSelf === true) && (rb.others?.allies === true)) ) errors.push(`${at}rollBonus.includeSelf: true, with others.allies`);
  if ( ("whileEffect" in rb) && !(Array.isArray(rb.whileEffect) && rb.whileEffect.length && rb.whileEffect.every(isId)) ) {
    errors.push(`${at}rollBonus.whileEffect: a list of effect ids (16 characters)`);
  }
  return errors;
}

/**
 * The reach of a help: `others.range` in its units, or the radius of the bearer's aura named by `others.aura` (null: no such aura on
 * the bearer, so no help).
 * @param {object} others
 * @param {{radius: number, units: string}|null} aura   The bearer's aura of that identifier, as the Core reads it.
 * @returns {{range: number, units: string}|null}
 */
export function helpReach(others, aura=null) {
  if ( !others ) return null;
  if ( others.aura ) return (aura && (Number(aura.radius) > 0)) ? { range: Number(aura.radius), units: aura.units ?? "ft" } : null;
  return { range: Number(others.range) || 0, units: others.units };
}
