/**
 * Core#353 (§659): the type of a part rolled by a heal activity, as dnd5e's `applyDamage` must read it. dnd5e applies a part as healing
 * only when its type is a key of `CONFIG.DND5E.healingTypes` (`healing`, `temphp`, `maximum`, documents/actor/actor.mjs); any other
 * type, or none, is subtracted from the hit points as damage. Imported data can carry a type that is not a key: D&D Beyond Importer
 * writes `tempHP` for temporary hit points (its `basicDamagePart({ type: "tempHP" })`), which dnd5e keeps (the field has no choices).
 * A heal is never damage: a key written in another case is that key; anything else (empty, unknown, a damage type) is `healing`.
 * Pure: the healing type keys are passed in.
 */

/**
 * @param {string|null|undefined} type    The rolled part's type.
 * @param {string[]} keys                 The healing type keys (`Object.keys(CONFIG.DND5E.healingTypes)`).
 * @returns {string}
 */
export function healingTypeOf(type, keys) {
  if ( keys.includes(type) ) return type;
  const lower = (typeof type === "string") ? type.toLowerCase() : "";
  return keys.find(k => k.toLowerCase() === lower) ?? "healing";
}

/**
 * The parts of a heal with their types made healing types (see `healingTypeOf`), and the types that had to be corrected.
 * @param {{type?: string}[]} parts
 * @param {string[]} keys
 * @returns {{parts: object[], corrected: {from: string|null, to: string}[]}}
 */
export function asHealing(parts, keys) {
  const corrected = [];
  const out = (parts ?? []).map(p => {
    const to = healingTypeOf(p?.type, keys);
    if ( to === p?.type ) return p;
    corrected.push({ from: p?.type ?? null, to });
    return { ...p, type: to };
  });
  return { parts: out, corrected };
}
