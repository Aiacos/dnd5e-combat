/**
 * Arcana lot 9 (F14): `sculptSpells`, the rule that spares creatures from the caster's own saving-throw spell — they succeed and take
 * nothing. `true` is Sculpt Spells as before (§28: an Evocation spell, up to 1 + the spell's level allies, the caster left out). An
 * object sets it:
 *   school   the school the spell must have ("evo" by default; null: any school)
 *   count    how many allies, fixed (default: 1 + the level the spell is cast at)
 *   self     the caster is spared too, on top of the count (Evoker Archmage: « himself and five creatures »)
 *   area     only an activity with an area (a template)
 *   features a feature's or an item's area activity too, not only a spell
 *   bonded   only the creature that carries an item of the same identifier (Boon Companions' Bands), each item spending one use;
 *            no count, no self
 * Pure: no Foundry.
 */

const KEYS = ["school", "count", "self", "area", "features", "bonded"];

/** The rule as an object with every field. */
export function normalizeSculpt(value) {
  const rule = (value === true) ? {} : (value ?? {});
  return {
    school: ("school" in rule) ? rule.school : "evo",
    count: Number.isInteger(rule.count) ? rule.count : null,
    self: rule.self === true,
    area: rule.area === true,
    features: rule.features === true,
    bonded: rule.bonded === true
  };
}

/** Validation errors of a `sculptSpells` value. */
export function validateSculpt(value, at="sculptSpells") {
  if ( value === true ) return [];
  if ( !value || (typeof value !== "object") || Array.isArray(value) ) return [`${at}: true or an object`];
  const errors = [];
  for ( const key of Object.keys(value) ) if ( !KEYS.includes(key) ) errors.push(`${at}.${key}: unknown key`);
  if ( ("school" in value) && (value.school !== null) && ((typeof value.school !== "string") || !value.school) ) errors.push(`${at}.school: a school id or null`);
  if ( ("count" in value) && (!Number.isInteger(value.count) || (value.count < 1)) ) errors.push(`${at}.count: a positive integer`);
  for ( const key of ["self", "area", "features", "bonded"] ) if ( (key in value) && (value[key] !== true) ) errors.push(`${at}.${key}: true`);
  if ( value.bonded && (("count" in value) || ("self" in value)) ) errors.push(`${at}.bonded: neither count nor self`);
  return errors;
}

/**
 * What the caster's rules spare in this use.
 * @param {Array<{rule: true|object, identifier?: string, usesLeft?: number}>} rules  The caster's `sculptSpells` rules.
 * @param {{spell: boolean, school?: string|null, level?: number, area?: boolean}} use  The use: a spell (its school, the level it is
 *   cast at), an area or not.
 * @returns {{count: number, self: boolean, bonds: string[]}|null}
 */
export function sculptFor(rules, { spell=false, school=null, level=0, area=false }={}) {
  let count = 0;
  let self = false;
  const bonds = [];
  for ( const { rule: raw, identifier=null, usesLeft=1 } of rules ?? [] ) {
    const rule = normalizeSculpt(raw);
    if ( !spell && !rule.features ) continue;
    if ( spell && rule.school && (school !== rule.school) ) continue;
    if ( rule.area && !area ) continue;
    if ( rule.bonded ) {
      if ( identifier && (usesLeft > 0) && !bonds.includes(identifier) ) bonds.push(identifier);
      continue;
    }
    count = Math.max(count, rule.count ?? (1 + (Number(level) || 0)));
    self ||= rule.self;
  }
  return (count || self || bonds.length) ? { count, self, bonds } : null;
}
