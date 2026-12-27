/**
 * A die added to a search (VIS-177 to VIS-182): what the choice made before the rolls does to each hidden roll. Pure rules.
 *  - `die`: rolled once, the same result added to every roll;
 *  - `reroll`: one d20 of each roll is rolled again and the better result kept (Heroic Inspiration, Lucky);
 *  - `set`: the d20 of each roll becomes a fixed value (Stroke of Luck).
 */

import { keptOf } from "../rolls/heroic.mjs";
import { paidReroll, rollBonusAnswers } from "../rolls/reroll.mjs";

/** The roll every search makes: what may be spent is judged on it alone, so that the list tells nothing of the others. */
export const SEARCH_SKILL = "prc";

/** The skills a hidden thing may be found with (the neighbours roll the other two). */
export const SEARCH_SKILLS = Object.freeze(["prc", "inv", "arc"]);

const KINDS = ["die", "reroll", "set"];

/**
 * What a `rollBonus` rule can do for a search, chosen before any die is seen; null when it cannot be offered (VIS-178).
 * @param {object|null} rule
 * @param {{ability?: string|null}} [check]  the ability of the character's Perception
 * @returns {"die"|"reroll"|"set"|null}
 */
export function searchKindOf(rule, { ability=null }={}) {
  if ( !rule?.on?.includes("check") || !rollBonusAnswers(rule) ) return null;
  if ( rule.skills && !rule.skills.includes(SEARCH_SKILL) ) return null;
  if ( rule.abilities && !rule.abilities.includes(ability) ) return null;
  if ( rule.statuses || rule.succeed ) return null;
  if ( rule.luck ) return "reroll";
  // A reroll answers a die already seen (`natural`) or a known failure; only a fixed d20 makes sense beforehand.
  if ( rule.reroll ) return (Number.isInteger(rule.reroll.sets) && !Number.isInteger(rule.reroll.natural) && !rule.reroll.during) ? "set" : null;
  return "die";
}

/**
 * The d20s of one roll after the choice.
 * @param {{values: number[], mode: "advantage"|"disadvantage"|null}} d20  the d20s in play and how one is kept
 * @param {"reroll"|"set"} kind
 * @param {number} value   the new d20, or the fixed value
 * @returns {{values: number[], kept: number, delta: number}}  `delta`: what the total gains, never negative
 */
export function changedD20({ values, mode }, kind, value) {
  const kept = keptOf(values, mode);
  const after = (kind === "set") ? values.map(v => Math.max(v, value)) : paidReroll({ values, mode, d20: kept }, value).values;
  const now = keptOf(after, mode);
  return (now > kept) ? { values: after, kept: now, delta: now - kept } : { values, kept, delta: 0 };
}

/** A choice as another client sent it back: only what is expected of it, or null. */
export function cleanSearchDie(die) {
  if ( !KINDS.includes(die?.kind) ) return null;
  const total = Math.trunc(Number(die.total) || 0);
  if ( (die.kind !== "reroll") && !(total > 0) ) return null;
  return { kind: die.kind, label: String(die.label ?? "").slice(0, 100), formula: String(die.formula ?? "").slice(0, 40), total };
}
