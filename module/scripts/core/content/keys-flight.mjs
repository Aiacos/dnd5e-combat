/**
 * Validation of `takesFlight` (Fly, Gaseous Form). Pure.
 *  `takesFlight: { effects, only? }`
 *  - `effects`: the ids of the item's effects that give a Fly Speed (the 2024 and the 2014 item under one identifier);
 *  - placed on a creature on the ground, such an effect puts it in the air (5 ft, no movement spent) in its flying mode; once it ends,
 *    a creature with no Fly Speed left goes back to its ground mode, and falls if it is aloft (runtime/spells/flight-spells.mjs);
 *  - `only`: flying is all that is left to the bearer (Gaseous Form) — it leaves climbing and swimming too, even if it already flew.
 */

import { isId, isObject } from "./shared.mjs";

/** @returns {string[]} The errors of `takesFlight` found in the entry. */
export function flightKeyErrors(entry, at) {
  if ( !("takesFlight" in entry) ) return [];
  const v = entry.takesFlight;
  const ok = isObject(v) && Array.isArray(v.effects) && (v.effects.length > 0) && v.effects.every(isId)
    && (!("only" in v) || (v.only === true)) && Object.keys(v).every(k => ["effects", "only"].includes(k));
  return ok ? [] : [`${at}takesFlight: { effects: [effect ids], only?: true }`];
}
