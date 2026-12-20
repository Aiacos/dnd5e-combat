/**
 * Heroes of Faerun F8, lot B1: validation of the content keys this lot adds (one function, one place). Pure.
 *  - `blocksForcedMove: { within, units }`  Tyro of the Gauntlet, Stand as One: the bearer's Reaction stops an ally within reach being
 *    pushed or pulled (runtime/engine/stand-as-one.mjs).
 *  - `onReady: { effect }`                  Tyro of the Gauntlet, Vigilant: taking the Ready action places that effect of the item on the
 *    bearer (runtime/turn/ready-effects.mjs).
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
  return errors;
}
