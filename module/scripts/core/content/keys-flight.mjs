/**
 * Validation of `takesFlight` (Fly, Gaseous Form). Pure.
 *  `takesFlight: { effects, only?, rises? }`
 *  - `effects`: the ids of the item's effects that give a Fly Speed (the 2024 and the 2014 item under one identifier);
 *  - once such an effect ends, a creature with no Fly Speed left goes back to its ground mode, and falls if it is aloft
 *    (runtime/spells/flight-spells.mjs);
 *  - `only`: flying is all that is left to the bearer (Gaseous Form) — it is put in the air as the effect arrives, 5 ft up, whatever it did;
 *  - `rises`: a creature on the ground is put in the air as the effect arrives, 5 ft up for free. No written rule gives that: used by no
 *    entry (Fly gives a Speed, its bearer takes off when it wants, at the cost of its movement).
 */

import { isId, isObject } from "./shared.mjs";

/** @returns {string[]} The errors of `takesFlight` found in the entry. */
export function flightKeyErrors(entry, at) {
  if ( !("takesFlight" in entry) ) return [];
  const v = entry.takesFlight;
  const ok = isObject(v) && Array.isArray(v.effects) && (v.effects.length > 0) && v.effects.every(isId)
    && ["only", "rises"].every(k => !(k in v) || (v[k] === true)) && Object.keys(v).every(k => ["effects", "only", "rises"].includes(k));
  return ok ? [] : [`${at}takesFlight: { effects: [effect ids], only?: true, rises?: true }`];
}
