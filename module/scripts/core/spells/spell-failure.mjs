/**
 * Lot 1 des chantiers du 2026-10-30 : échec d'un sort lancé sous un effet qui le gêne (Lenteur, PHB 2024 — « si elle lance un sort
 * avec une composante somatique, il y a 25 % de chances que le sort échoue »). Pur : les règles se lisent dans le contenu des items
 * d'origine des effets du lanceur (`spellFailure`), le jet se fait ailleurs.
 */

import { ABILITIES } from "../content/enums.mjs";

/** Les composantes qu'une règle peut nommer (propriétés dnd5e d'un sort). */
export const SPELL_COMPONENTS = Object.freeze(["vocal", "somatic", "material"]);

/**
 * Validation of `spellFailure`: `{ chance: 1–100, component? }` (a d100, Slow) or, Arcana family 3, `{ save: ability, component? }`
 * (a saving throw to cast, against the spell save DC of the effect's origin: Power Word Pain). The errors, empty when valid.
 */
export function validateSpellFailure(f, at="") {
  const isObj = f && (typeof f === "object") && !Array.isArray(f);
  if ( !isObj ) return [`${at}spellFailure: { chance: 1–100, component? } or { save: ability, component? }`];
  const errors = [];
  const byChance = "chance" in f;
  const bySave = "save" in f;
  if ( byChance === bySave ) errors.push(`${at}spellFailure: either chance or save`);
  if ( byChance && !(Number.isInteger(f.chance) && (f.chance >= 1) && (f.chance <= 100)) ) errors.push(`${at}spellFailure.chance: 1–100`);
  if ( bySave && !ABILITIES.includes(f.save) ) errors.push(`${at}spellFailure.save: one of ${ABILITIES.join(", ")}`);
  if ( ("component" in f) && !SPELL_COMPONENTS.includes(f.component) ) errors.push(`${at}spellFailure.component: one of ${SPELL_COMPONENTS.join(", ")}`);
  const extra = Object.keys(f).filter(k => !["chance", "save", "component"].includes(k));
  if ( extra.length ) errors.push(`${at}spellFailure: unknown ${extra.join(", ")}`);
  return errors;
}

/**
 * La règle d'échec qui s'applique à un sort, ou null. `rules` : les `spellFailure` des effets du lanceur, avec le nom de l'item qui
 * les porte (`{ chance, component?, name }`) ; `properties` : les propriétés du sort lancé. La plus forte chance l'emporte (deux
 * Lenteurs ne se cumulent pas).
 */
export function failureFor(rules, properties) {
  const has = new Set(properties ?? []);
  let best = null;
  for ( const rule of rules ?? [] ) {
    if ( rule?.save ) continue;
    const chance = Number(rule?.chance);
    if ( !(chance > 0) ) continue;
    if ( rule.component && !has.has(rule.component) ) continue;
    if ( !best || (chance > best.chance) ) best = { ...rule, chance };
  }
  return best;
}

/**
 * Arcana family 3: the saving throws to make before casting a spell (`spellFailure.save`, Power Word Pain) — `rules` as `failureFor`,
 * each with its `dc` (the spell save DC of the effect's origin; a rule without a finite DC is left out). One per item name (two
 * effects of the same spell do not stack), the highest DC kept.
 * @returns {Array<{save: string, dc: number, name: string}>}
 */
export function savesToCast(rules, properties) {
  const has = new Set(properties ?? []);
  const byName = new Map();
  for ( const rule of rules ?? [] ) {
    if ( !rule?.save || !Number.isFinite(rule.dc) ) continue;
    if ( rule.component && !has.has(rule.component) ) continue;
    const prior = byName.get(rule.name);
    if ( !prior || (rule.dc > prior.dc) ) byName.set(rule.name, { ...rule });
  }
  return [...byName.values()];
}

/** Le sort échoue-t-il sur ce jet de d100 ? (« 25 % de chances » : 1 à 25.) */
export function spellFailed(chance, d100) {
  return Number.isFinite(d100) && (d100 <= chance);
}
