/**
 * The "1 or 2 counts as 3" damage dice (content key `greatWeaponFighting`). Pure.
 *
 *  - `greatWeaponFighting: true` — the Great Weapon Fighting style: the weapon's dice of a melee attack with a two-handed (or
 *    versatile, held in two hands) weapon (runtime/characters/fighter.mjs). §654: every damage part written on the weapon's attack
 *    activity counts (its base die and any extra part, e.g. a magic weapon's own 1d4 lightning), never the dice another feature or
 *    spell adds (their own rolls, or bonuses appended to a part), nor a part an enchantment from elsewhere adds (`weaponOwnRolls`).
 *  - Arcana lot 9, the spell form `{ spells: "slot", uses?, status? }` (Boon of Erupting Spellpower, Spell Overload): offered to the
 *    caster before the damage roll of a spell cast with a spell slot, paid with a use of the `uses` activity; every die of that roll
 *    counts 1 and 2 as 3, and each creature the roll damages gains the condition `status` (Prone).
 */

import { isId, isObject } from "../content/shared.mjs";

/** The dice of a formula part become "min3" (not those that already carry a modifier of that kind). */
export const minThree = part => String(part).replace(/(\d*d\d+)(?![\dmrxk])/g, "$1min3");

/**
 * §654: which damage rolls of a weapon attack come from the weapon's own sheet. dnd5e builds one roll per damage part of the
 * activity, in order, and drops a part that yields no formula (data/activity/base-activity.mjs `getDamageConfig`); the base part
 * is flagged `base`. Rolls pushed after them (Hunter's Mark, Sneak Attack, a smite…) are never the weapon's.
 * An extra part is the weapon's when it is written in the activity's stored data (`stored`). Any other part was added by an effect:
 * dnd5e marks an enchantment's part `enchantment` (enchantment.mjs) but the mark does not survive the activity's preparation
 * (seen on dnd5e 6.1.2), so it is matched, by formula and types, to one of the weapon's enchantment parts (`enchantments`): raised
 * only when the weapon enchanted itself (a magic weapon that ignites itself), not when a spell or another item did (user's decision,
 * 2026-12-08). Unmatched, or of unknown origin: not raised, and counted in `unknown`.
 * @param {{base?: boolean, enchantment?: boolean, formula?: string, types?: string[]}[]} parts   The activity's prepared parts.
 * @param {{base?: boolean, options?: {types?: string[]}}[]} rolls                              The roll configurations.
 * @param {object} [sources]
 * @param {{formula: string, types: string[]}[]} [sources.stored]                               The parts in the stored activity.
 * @param {{formula: string, types: string[], self: boolean|null}[]} [sources.enchantments]     The weapon's enchantment parts.
 * @returns {{rolls: number[], unknown: number}|null}   Indexes into `rolls`, and how many added parts were left for want of a known
 *   weapon origin; null when parts and rolls do not line up (the caller falls back to the base roll).
 */
export function weaponOwnRolls(parts, rolls, { stored=[], enchantments=[] }={}) {
  const out = [];
  const written = [...stored];
  const added = [...enchantments];
  const sameTypes = (a, b) => [...(a ?? [])].sort().join() === [...(b ?? [])].sort().join();
  const take = (list, part) => {
    const j = list.findIndex(e => (e.formula === part.formula) && sameTypes(e.types, part.types));
    return (j >= 0) ? list.splice(j, 1)[0] : null;
  };
  let unknown = 0;
  let k = 0;
  for ( const [i, part] of parts.entries() ) {
    if ( !part.formula && (i !== 0) ) continue;
    const roll = rolls[k];
    if ( !roll || (!!part.base !== !!roll.base) ) return null;
    const want = [...(part.types ?? [])].sort().join();
    const have = [...(roll.options?.types ?? [])].sort().join();
    if ( !part.base && want && (want !== have) ) return null;
    if ( part.base || (!part.enchantment && take(written, part)) ) out.push(k);
    else {
      const source = take(added, part);
      if ( source?.self === true ) out.push(k);
      else if ( source?.self !== false ) unknown++;
    }
    k++;
  }
  return { rolls: out, unknown };
}

/**
 * §654: a damage part as dnd5e's DamageData writes its formula (`formula`: custom formula with its modifiers, or the dice and the
 * bonus) — for a part of the stored activity, or the value of an enchantment change `system.damage.parts` (enchantment.mjs: an object
 * is a DamageData, an array `[[formula, type]]` a custom formula). Null if unreadable or without a formula.
 * @param {string|object|Array} value
 * @returns {{formula: string, types: string[]}|null}
 */
export function enchantmentDamagePart(value) {
  let v = value;
  if ( typeof v === "string" ) { try { v = JSON.parse(v); } catch { return null; } }
  if ( Array.isArray(v) ) {
    const [formula, type] = Array.isArray(v[0]) ? v[0] : [];
    return formula ? { formula: String(formula), types: type ? [String(type)] : [] } : null;
  }
  if ( !v || (typeof v !== "object") ) return null;
  const types = Array.from(v.types ?? []).map(String);
  const modifiers = Array.from(v.modifiers ?? []).join("");
  if ( v.custom?.enabled ) {
    const custom = String(v.custom.formula ?? "").replace(/(?:\d|\))?d(?:\d+\w*|\([^)]+\)\d*\w*)/, `$&${modifiers}`);
    return custom ? { formula: custom, types } : null;
  }
  let formula = (v.number && v.denomination) ? `${v.number}d${v.denomination}${modifiers}` : "";
  if ( v.bonus ) formula = formula ? `${formula} + ${v.bonus}` : String(v.bonus);
  return formula ? { formula, types } : null;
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
