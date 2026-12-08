/**
 * The "1 or 2 counts as 3" damage dice (content key `greatWeaponFighting`). Pure.
 *
 *  - `greatWeaponFighting: true` — the Great Weapon Fighting style: the weapon's dice of a melee attack with a two-handed (or
 *    versatile, held in two hands) weapon (runtime/characters/fighter.mjs).
 *  - Arcana lot 9, the spell form `{ spells: "slot", uses?, status? }` (Boon of Erupting Spellpower, Spell Overload): offered to the
 *    caster before the damage roll of a spell cast with a spell slot, paid with a use of the `uses` activity; every die of that roll
 *    counts 1 and 2 as 3, and each creature the roll damages gains the condition `status` (Prone).
 */

import { isId, isObject } from "../content/shared.mjs";

/** The dice of a formula part become "min3" (not those that already carry a modifier of that kind). */
export const minThree = part => String(part).replace(/(\d*d\d+)(?![\dmrxk])/g, "$1min3");

/** Is the rule the weapon fighting style (`true`)? The spell form is an object. */
export const weaponStyle = rule => rule === true;

/** Is the rule the spell form (`{ spells: "slot" }`)? */
export const spellSurge = rule => !!rule && (typeof rule === "object") && (rule.spells === "slot");

/**
 * Is the spell form offered for this damage roll?
 * @param {object} rule                       The item's `greatWeaponFighting`.
 * @param {{isSpell?: boolean, slot?: boolean}|null} cast   The cast (adapter/spells/after-cast.mjs `castOf`), or null.
 * @param {{left: number}|null} uses          What pays it (null: nothing to pay).
 */
export function surgeOffered(rule, cast, uses=null) {
  if ( !spellSurge(rule) || !cast?.isSpell || !cast.slot ) return false;
  return !rule.uses || ((uses?.left ?? 0) > 0);
}

/** Content validation of `greatWeaponFighting`: `true`, or `{ spells: "slot", uses?: activity id, status?: condition id }`. */
export function validateGreatWeaponFighting(rule) {
  if ( rule === true ) return [];
  const ok = isObject(rule) && Object.keys(rule).every(k => ["spells", "uses", "status"].includes(k)) && (rule.spells === "slot")
    && (!("uses" in rule) || isId(rule.uses)) && (!("status" in rule) || ((typeof rule.status === "string") && !!rule.status));
  return ok ? [] : ["greatWeaponFighting: true or { spells: \"slot\", uses?, status? }"];
}
