/**
 * F2 / F5: the effects of an item that belong to its caster (`casterEffects`: { <activity id>: [effect ids] }), put on the caster when the
 * activity is used (runtime/spells/caster-effects.mjs). Brick 3b (Heroes of Faerun F5): `{ choose: [effect ids] }` — one of them, chosen
 * by the caster as the spell is cast (Songal's Elemental Suffusion: « choose one of the following damage types »).
 *
 * Pure functions, no Foundry.
 */

import { isId, isObject } from "../content/shared.mjs";

/**
 * What the declaration of one activity asks: the effects to put on the caster, and whether only one of them is chosen.
 * @param {string[]|{choose: string[]}} value
 * @returns {{ids: string[], choose: boolean}}
 */
export function casterEffectPlan(value) {
  if ( Array.isArray(value) ) return { ids: value, choose: false };
  return { ids: Array.isArray(value?.choose) ? value.choose : [], choose: true };
}

/**
 * @param {*} value  The `casterEffects` key of an entry.
 * @param {string} at
 * @returns {string[]}
 */
export function casterEffectsErrors(value, at) {
  const listOk = list => Array.isArray(list) && list.length && list.every(isId);
  const oneOk = v => listOk(v) || (isObject(v) && (Object.keys(v).length === 1) && listOk(v.choose) && (v.choose.length >= 2));
  if ( isObject(value) && Object.keys(value).length && Object.entries(value).every(([id, v]) => isId(id) && oneOk(v)) ) return [];
  return [`${at}: { <activity id>: [effect ids] | { choose: [two or more effect ids] } }`];
}
