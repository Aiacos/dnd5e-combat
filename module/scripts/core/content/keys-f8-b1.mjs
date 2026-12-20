/**
 * Heroes of Faerun F8, lot B1: validation of the content keys this lot adds (one function, one place). Pure.
 *  - `blocksForcedMove: { within, units }`  Tyro of the Gauntlet, Stand as One: the bearer's Reaction stops an ally within reach being
 *    pushed or pulled (runtime/engine/stand-as-one.mjs).
 *  - `onReady: { effect }`                  Tyro of the Gauntlet, Vigilant: taking the Ready action places that effect of the item on the
 *    bearer (runtime/turn/ready-effects.mjs).
 *  - `helpEffect: { effect }`             Harper Teamwork, Withering Wordplay: the Help action on an enemy places that effect of the item on
 *    the enemy (runtime/attack/help-effect.mjs).
 *  - `sharesCondition: { conditions, within, units }`  Harper Teamwork, Inspiring Willpower: a save that ends one of these conditions on the
 *    bearer lets it end the same condition on an ally it sees within reach (runtime/effects/share-end.mjs).
 */

import { isId, isObject } from "./shared.mjs";

const plain = isObject;
const only = (v, keys) => Object.keys(v).every(k => keys.includes(k));

/** @returns {string[]} The errors of the lot's keys found in the entry. */
export function f8B1KeyErrors(entry, at) {
  const errors = [];
  if ( "blocksForcedMove" in entry ) {
    const v = entry.blocksForcedMove;
    if ( !plain(v) || !Number.isFinite(v.within) || (v.within <= 0) || (typeof v.units !== "string") || !v.units || !only(v, ["within", "units"]) ) {
      errors.push(`${at}blocksForcedMove: { within, units }`);
    }
  }
  if ( "onReady" in entry ) {
    const v = entry.onReady;
    if ( !plain(v) || !isId(v.effect) || !only(v, ["effect"]) ) errors.push(`${at}onReady: { effect: <16-character effect id of the item> }`);
  }
  if ( "helpEffect" in entry ) {
    const v = entry.helpEffect;
    if ( !plain(v) || !isId(v.effect) || !only(v, ["effect"]) ) errors.push(`${at}helpEffect: { effect: <16-character effect id of the item> }`);
  }
  if ( "sharesCondition" in entry ) {
    const v = entry.sharesCondition;
    if ( !plain(v) || !Array.isArray(v.conditions) || !v.conditions.length || !v.conditions.every(c => (typeof c === "string") && c)
      || !Number.isFinite(v.within) || (v.within <= 0) || (typeof v.units !== "string") || !v.units || !only(v, ["conditions", "within", "units"]) ) {
      errors.push(`${at}sharesCondition: { conditions: [status], within, units }`);
    }
  }
  return errors;
}
