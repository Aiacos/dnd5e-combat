/**
 * The "1 or 2 counts as 3" damage dice (content key `greatWeaponFighting`). Pure.
 *
 *  - `greatWeaponFighting: true` — the Great Weapon Fighting style: the weapon's dice of a melee attack with a two-handed (or
 *    versatile, held in two hands) weapon (runtime/characters/fighter.mjs). §653: every damage part written on the weapon's attack
 *    activity counts (its base die and any extra part, e.g. a magic weapon's own 1d4 lightning), never the dice another feature or
 *    spell adds (their own rolls, or bonuses appended to a part), nor a part an enchantment adds (`weaponOwnRolls`).
 *  - Arcana lot 9, the spell form `{ spells: "slot", uses?, status? }` (Boon of Erupting Spellpower, Spell Overload): offered to the
 *    caster before the damage roll of a spell cast with a spell slot, paid with a use of the `uses` activity; every die of that roll
 *    counts 1 and 2 as 3, and each creature the roll damages gains the condition `status` (Prone).
 */

import { isId, isObject } from "../content/shared.mjs";

/** The dice of a formula part become "min3" (not those that already carry a modifier of that kind). */
export const minThree = part => String(part).replace(/(\d*d\d+)(?![\dmrxk])/g, "$1min3");

/**
 * §653: which damage rolls of a weapon attack come from the weapon's own sheet. dnd5e builds one roll per damage part of the
 * activity, in order, and drops a part that yields no formula (data/activity/base-activity.mjs `getDamageConfig`); the base part
 * is flagged `base`, a part added by an enchantment `enchantment` (data/active-effect/enchantment.mjs). Rolls pushed after them
 * (Hunter's Mark, Sneak Attack, a smite…) are never the weapon's.
 * @param {{base?: boolean, enchantment?: boolean, formula?: string, types?: string[]}[]} parts   The activity's prepared parts.
 * @param {{base?: boolean, options?: {types?: string[]}}[]} rolls                              The roll configurations.
 * @returns {number[]|null}   Indexes into `rolls`; null when parts and rolls do not line up (the caller falls back to the base roll).
 */
export function weaponOwnRolls(parts, rolls) {
  const out = [];
  let k = 0;
  for ( const [i, part] of parts.entries() ) {
    if ( !part.formula && (i !== 0) ) continue;
    const roll = rolls[k];
    if ( !roll || (!!part.base !== !!roll.base) ) return null;
    const want = [...(part.types ?? [])].sort().join();
    const have = [...(roll.options?.types ?? [])].sort().join();
    if ( !part.base && want && (want !== have) ) return null;
    if ( part.base || !part.enchantment ) out.push(k);
    k++;
  }
  return out;
}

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
