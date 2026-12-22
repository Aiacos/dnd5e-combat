/**
 * Issue #172: validation of `attunedStrike` (Elemental Attunement, Monk). Pure.
 *  `attunedStrike: { reach: { value, units }, types, save, move: { value, units } }`
 *  - the feature enchants itself, and dnd5e places that enchantment (not the in-place switch of runtime/spells/enchant.mjs);
 *  - while it is on: the Unarmed Strikes of the bearer reach `reach` farther and may deal one of `types` instead of their own;
 *  - after a hit that dealt one of `types`, the bearer may ask for the save of the activity `save`; failed, it pushes or pulls up to `move`.
 */

import { isId, isObject } from "./shared.mjs";

const only = (v, keys) => Object.keys(v).every(k => keys.includes(k));
const isLength = v => isObject(v) && Number.isFinite(v.value) && (v.value > 0) && (typeof v.units === "string") && !!v.units && only(v, ["value", "units"]);

/** @returns {string[]} The errors of `attunedStrike` found in the entry. */
export function monkKeyErrors(entry, at) {
  if ( !("attunedStrike" in entry) ) return [];
  const v = entry.attunedStrike;
  const ok = isObject(v) && isLength(v.reach) && isLength(v.move) && isId(v.save) && only(v, ["reach", "types", "save", "move"])
    && Array.isArray(v.types) && (v.types.length > 0) && v.types.every(t => (typeof t === "string") && t);
  return ok ? [] : [`${at}attunedStrike: { reach: { value, units }, types: [damage types], save: <activity id>, move: { value, units } }`];
}
