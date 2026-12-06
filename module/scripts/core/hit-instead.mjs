/**
 * An attack whose author may, before rolling, give up its damage for a sibling save of the item (content key `hitInstead`): Energy
 * Bow, Arrow of Restraint — "you can choose to restrain the target instead of dealing damage; if the arrow hits, the target must
 * succeed on a DC 15 Strength saving throw or have the Restrained condition for 1 minute". Pure functions.
 */

/** The two answers to the question asked at use time. */
export const HIT_INSTEAD_CHOICES = Object.freeze(["instead", "damage"]);

/** The answer carried by a use or by its card, or null when none (or an unknown value) is. */
export function hitInsteadChoice(value) {
  return HIT_INSTEAD_CHOICES.includes(value) ? value : null;
}

/**
 * Why the sibling activity cannot replace the damage of this attack, as stable keys (empty: it can). The rule asks for one target,
 * a creature, and a ranged attack; each reason is a refusal the author may force.
 * @param {object} use
 * @param {{creature: boolean}[]} use.targets  The targets of the use.
 * @param {boolean} use.ranged                 Is this a ranged attack?
 * @returns {string[]}  Among "notRanged", "noSingleTarget", "notCreature".
 */
export function hitInsteadRefusals({ targets, ranged }) {
  const reasons = [];
  if ( ranged !== true ) reasons.push("notRanged");
  if ( (targets ?? []).length !== 1 ) reasons.push("noSingleTarget");
  else if ( targets[0]?.creature !== true ) reasons.push("notCreature");
  return reasons;
}

/** The errors of the key. Empty = valid. */
export function validateHitInstead(rule, at, isId) {
  const ok = rule && (typeof rule === "object") && !Array.isArray(rule) && ((rule.activity === "sole") || isId(rule.activity))
    && Object.keys(rule).every(k => k === "activity");
  return ok ? [] : [`${at}hitInstead: { activity: activity id | "sole" }`];
}
