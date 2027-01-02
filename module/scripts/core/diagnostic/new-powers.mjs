/**
 * §885: does a correction of an item's data (`dataFixes`, core/content/data-fixes.mjs) also give its bearer a power at once? Pure.
 *
 * Owner's decision, 2026-12-31: a repair line that gives a power at once is left for the GM to tick; a line that only corrects data stays
 * ticked. A correction plan can do both, so the diagnostic splits it into two lines.
 */
import { effectRole } from "./effect-roles.mjs";

/** The changes of an effect that name something to change (some compendium effects hold an empty line). */
const realChanges = effect => (effect?.system?.changes ?? effect?.changes ?? []).filter(c => c?.key);

/** Is this effect at work on the item's bearer by itself, and does it change something? An enchantment changes its item, not the bearer. */
const gives = (data, effect) => !!effect && (effect.type !== "enchantment") && (effectRole(data, effect) === "passive")
  && ((realChanges(effect).length > 0) || ((effect.statuses ?? []).length > 0));

/**
 * The effects that give their bearer something after the correction and gave nothing before: created, woken up, or empty until then. A value
 * corrected on an effect already at work (+1 to the wrong ability) is a correction, not a new power.
 * @param {object} before  Item source data.
 * @param {object} after   The same, corrected.
 * @returns {object[]}  The effects, as corrected.
 */
export function newPowers(before, after) {
  const old = new Map((before?.effects ?? []).map(e => [e._id, e]));
  return (after?.effects ?? []).filter(e => gives(after, e) && !gives(before, old.get(e._id)));
}

/**
 * The correction plan (`dataFixPlan`) in two: what only corrects data, and what gives these powers.
 * @param {{ item: object, effects: object[], create: object[], fields: string[] }} plan
 * @param {Iterable<string>} ids  The effects that give a power (`newPowers`).
 * @returns {{ data: object, powers: object }}  Two plans of the same shape.
 */
export function splitPlan(plan, ids) {
  const mine = new Set(ids);
  const ofPower = field => [...mine].some(id => field.startsWith(`effect ${id}`));
  const part = wanted => ({ item: wanted ? {} : plan.item, effects: plan.effects.filter(e => mine.has(e._id) === wanted),
    create: plan.create.filter(e => mine.has(e._id) === wanted), fields: plan.fields.filter(f => ofPower(f) === wanted) });
  return { data: part(false), powers: part(true) };
}
