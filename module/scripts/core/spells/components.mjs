/**
 * Spells cast without some of their components (content key `spellComponents`, Arcana lot 6, family F10). Pure: no Foundry.
 *
 * A rule names the components its bearer does without (`waive`), and which spells it covers:
 *  - `school`: spells of that school (or of one of a list);
 *  - `slot: true`: only when the spell is cast with a spell slot;
 *  - `granted`: only the spell this item granted through that advancement (dnd5e `flags.dnd5e.advancementOrigin`,
 *    "<item id>.<advancement id>"); with `atWill: true`, that spell is also cast without a slot.
 *
 * What the Core does with a waived component: a waived Verbal component is not stopped by Silence and does not betray a hiding caster;
 * a waived Somatic component needs no free hand. A spell left with none of its components is not perceived: no Counterspell (as Subtle
 * Spell). Material components are not otherwise checked by the Core; one with a cost, or consumed, is waived only by a rule with
 * `costly: true` (a granted spell cast "without components"; not a school Adept).
 */

import { SPELL_COMPONENTS } from "./spell-failure.mjs";

const SCHOOLS = Object.freeze(["abj", "con", "div", "enc", "evo", "ill", "nec", "trs"]);
const KEYS = Object.freeze(["waive", "school", "slot", "granted", "atWill", "costly"]);

/** Validation of one rule or of a list of rules: the errors, empty when it is valid. */
export function validateSpellComponents(value, at="") {
  const rules = Array.isArray(value) ? value : [value];
  const ok = rules.length && rules.every(r => r && (typeof r === "object") && !Array.isArray(r)
    && Object.keys(r).every(k => KEYS.includes(k))
    && Array.isArray(r.waive) && r.waive.length && r.waive.every(c => SPELL_COMPONENTS.includes(c))
    && (!("school" in r) || [r.school].flat().every(s => SCHOOLS.includes(s)))
    && (!("slot" in r) || (r.slot === true)) && (!("costly" in r) || ((r.costly === true) && r.waive?.includes?.("material")))
    && (!("granted" in r) || ((typeof r.granted === "string") && /^[a-zA-Z0-9]{16}$/.test(r.granted)))
    && (!("atWill" in r) || ((r.atWill === true) && ("granted" in r) && !("slot" in r))));
  return ok ? [] : [`${at}spellComponents: { waive: ("vocal"|"somatic"|"material")[], school?, slot?: true, granted?: advancement id, `
    + "atWill?: true (with granted, without slot), costly?: true (with material) } or a list of them"];
}

/**
 * Does a rule cover this cast?
 * @param {object} rule      One rule, with `itemId` (the id of the item that carries it, for `granted`).
 * @param {{school?: string|null, slot?: boolean, origin?: string|null, costlyMaterial?: boolean}} spell  The spell's school,
 *                           whether a slot pays it, its dnd5e advancement origin, and whether its Material component has a cost or
 *                           is consumed.
 */
export function componentRuleCovers(rule, spell) {
  if ( !rule ) return false;
  if ( rule.school && ![rule.school].flat().includes(spell?.school) ) return false;
  if ( rule.slot && !spell?.slot ) return false;
  if ( rule.granted && (spell?.origin !== `${rule.itemId}.${rule.granted}`) ) return false;
  return true;
}

/** The components the bearer does without for this cast (a Set, empty when no rule covers it). */
export function waivedComponents(rules, spell) {
  const out = new Set();
  for ( const rule of rules ?? [] ) {
    if ( !componentRuleCovers(rule, spell) ) continue;
    // A Material component with a cost, or consumed by the spell, is waived only by a rule that says so (`costly: true`).
    for ( const c of rule.waive ?? [] ) if ( (c !== "material") || !spell?.costlyMaterial || rule.costly ) out.add(c);
  }
  return out;
}

/** Is this spell cast without a slot (a granted spell cast at will)? The slot is not asked for: `slot` is not read. */
export function castsAtWill(rules, spell) {
  return (rules ?? []).some(r => r?.atWill && componentRuleCovers({ ...r, slot: false }, spell));
}

/**
 * Is the cast imperceptible: something waived, and none of the spell's own components left? (As Subtle Spell: no Counterspell.)
 * @param {Iterable<string>} properties  The spell's properties (dnd5e: "vocal", "somatic", "material"…).
 * @param {Set<string>} waived
 */
export function noComponentLeft(properties, waived) {
  if ( !waived?.size ) return false;
  const has = new Set(properties ?? []);
  return SPELL_COMPONENTS.every(c => !has.has(c) || waived.has(c));
}
