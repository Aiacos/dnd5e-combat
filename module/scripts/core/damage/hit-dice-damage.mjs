/**
 * Arcana lot 9 (Evocation Adept, Fueled Evocation): the content key `hitDiceDamage` — before the damage roll of a spell the bearer casts
 * (of the school `school`, if given), it may spend up to `max` of its unexpended Hit Point Dice; their roll is added to that damage roll,
 * at the spell's damage type, the formula following the die spent (two d8 → "2d8"). `oncePerTurn`: once per turn, in combat. Pure.
 *
 * Approximated: the dice spent in one use are of one size (a character with d10 and d6 Hit Dice picks 1d10, 2d10, 1d6 or 2d6).
 */

import { isObject } from "../content/shared.mjs";

/** Validation of `hitDiceDamage`: `{ school?: three-letter school key, max?: integer 1–5, oncePerTurn?: true }`. */
export function validateHitDiceDamage(rule, at="") {
  const ok = isObject(rule) && Object.keys(rule).every(k => ["school", "max", "oncePerTurn", "damageType"].includes(k))
    && (!("school" in rule) || ((typeof rule.school === "string") && /^[a-z]{3}$/.test(rule.school)))
    && (!("damageType" in rule) || ((typeof rule.damageType === "string") && /^[a-z]+$/.test(rule.damageType)))
    && (!("max" in rule) || (Number.isInteger(rule.max) && (rule.max >= 1) && (rule.max <= 5)))
    && (!("oncePerTurn" in rule) || (rule.oncePerTurn === true));
  return ok ? [] : [`${at}hitDiceDamage: { school?: school key (3 letters), max?: integer 1–5, oncePerTurn?: true, damageType?: damage type the spell must deal }`];
}

/** The most dice one use spends (default 2). */
export const hitDiceMax = rule => (Number.isInteger(rule?.max) ? rule.max : 2);

/**
 * Is the rule offered before this damage roll?
 * @param {object} rule                                   The item's `hitDiceDamage`.
 * @param {{isSpell?: boolean, school?: string|null}|null} cast   The cast (adapter/spells/after-cast.mjs `castOf`), or null.
 * @param {{available: number, usedThisTurn?: boolean}} state     Unexpended Hit Point Dice; already used this turn.
 */
export function hitDiceDamageOffered(rule, cast, { available=0, usedThisTurn=false }={}) {
  if ( !isObject(rule) || !cast?.isSpell ) return false;
  if ( rule.school && (cast.school !== rule.school) ) return false;
  // Faerun F8 (Spellfire Adept): only a spell that deals this damage type.
  if ( rule.damageType && !(cast.damageTypes ?? []).includes(rule.damageType) ) return false;
  if ( (rule.oncePerTurn === true) && usedThisTurn ) return false;
  return (Number(available) || 0) > 0;
}

/**
 * The choices offered: for each die size the creature still has (largest first), 1 to `max` dice of it, as many as it has.
 * @param {Record<string, number>} bySize   Unexpended dice by size ("d8" → 3), dnd5e `attributes.hd.bySize`.
 * @param {object} rule
 * @returns {Array<{die: string, count: number, formula: string}>}
 */
export function hitDiceChoices(bySize, rule) {
  const max = hitDiceMax(rule);
  const sizes = Object.entries(bySize ?? {}).filter(([die, n]) => /^d\d+$/.test(die) && ((Number(n) || 0) > 0))
    .sort(([a], [b]) => Number(b.slice(1)) - Number(a.slice(1)));
  return sizes.flatMap(([die, n]) => Array.from({ length: Math.min(max, Number(n)) }, (_, i) => ({ die, count: i + 1, formula: `${i + 1}${die}` })));
}
