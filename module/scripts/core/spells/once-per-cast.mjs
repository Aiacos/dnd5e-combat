/**
 * #291 (§569): "once per cast" — a bonus that goes to ONE damage roll of a spell (Elemental Affinity, SRD 5.2: "add your Charisma
 * modifier to one damage roll of that spell"), however many damage rolls the cast makes (Scorching Ray's rays, Magic Missile's
 * darts, Chromatic Orb's leaps).
 *
 * Pure functions, no Foundry.
 */

/**
 * The usage message that stands for the whole cast: a chained projectile points to the first (`projectileOf`,
 * runtime/spells/projectiles.mjs), a leap to the usage it bounces from (`leap.of`, ui/pointer-offers.mjs); anything else is its own cast.
 * @param {{id: string, projectileOf?: string|null, leapOf?: string|null}|null} usage
 * @returns {string|null}
 */
export function castIdOf(usage) {
  if ( !usage?.id ) return null;
  return usage.projectileOf || usage.leapOf || usage.id;
}

/**
 * Is this use a further roll of a cast already made (a chained projectile, a leap), not a new use of the action? Read from the engine's
 * part of the usage config. What an action costs is paid by the first use only.
 * @param {{projectileOf?: string|null, leap?: object|null}|null|undefined} ours
 * @returns {boolean}
 */
export function followsCast(ours) {
  return !!(ours?.projectileOf || ours?.leap);
}

/**
 * The dnd5e rule bonuses (`dnd5e.bonus` changes, dnd5e 6.1) one damage roll just took, split by the once-per-cast limit.
 * `keyOf(rule)` names the limit a rule falls under (null: none); `isSpent(key)` says whether the cast already used it. A limited
 * rule is kept for the first roll of the cast, dropped from every later one.
 * @param {Array<{value: any}>} fresh   The rules this roll took, in order.
 * @param {{keyOf: (rule: object) => string|null, isSpent: (key: string) => boolean}} limits
 * @returns {{formula: string, taken: string[], dropped: object[]}}  `formula`: the rule bonus left for this roll ("" for none).
 */
export function splitRuleBonus(fresh, { keyOf, isSpent }) {
  const kept = [];
  const taken = [];
  const dropped = [];
  for ( const rule of fresh ?? [] ) {
    const key = keyOf(rule);
    if ( !key ) kept.push(rule);
    else if ( isSpent(key) || taken.includes(key) ) dropped.push(rule);
    else {
      kept.push(rule);
      taken.push(key);
    }
  }
  return { formula: kept.map(r => String(r.value)).join(" + "), taken, dropped };
}
