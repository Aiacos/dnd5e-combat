/**
 * Swapping places (content key `swapPlaces`, §90; Arcana lot 7, family F6 — B2). Pure: no Foundry.
 *
 * `swapPlaces: { activity, teleport?, maxSize? }` — using the activity swaps the places of its user and of the creature targeted at use.
 *  - `activity`: an activity id, or a list of them (one feature, an activity per level band: Benign Transposition).
 *  - Without `teleport` (Bait and Switch, §90): the creature is within 5 feet, the user pays 5 feet of movement.
 *  - `teleport: true` (Benign Transposition, Fiendish Swap): both teleport, as far as the activity's teleport distance or range, no
 *    movement spent; no creature targeted, no swap (the activity's own teleport stays as it is). `maxSize`: the other creature's size is
 *    at most this one (« a willing Small or Medium creature »). A swap too far, or with a creature too large, can be forced.
 */

const ID = /^[a-zA-Z0-9]{16}$/;

/** dnd5e's size keys, smallest first (CONFIG.DND5E.actorSizes). */
export const SIZE_ORDER = Object.freeze(["tiny", "sm", "med", "lg", "huge", "grg"]);

/** The activity ids the rule covers (an id, or a list). */
export const swapActivities = rule => [rule?.activity ?? []].flat().filter(id => ID.test(String(id)));

/** Validation: the errors, empty when it is valid. */
export function validateSwapPlaces(value, at="") {
  const ids = (value && (typeof value === "object") && !Array.isArray(value)) ? [value.activity].flat() : [];
  const ok = ids.length && ids.every(id => ID.test(String(id ?? "")))
    && (!("teleport" in value) || (value.teleport === true))
    && (!("maxSize" in value) || ((value.teleport === true) && SIZE_ORDER.includes(value.maxSize)))
    && Object.keys(value).every(k => ["activity", "teleport", "maxSize"].includes(k));
  return ok ? [] : [`${at}swapPlaces: { activity (activity id, or a list), teleport?: true, maxSize?: ${SIZE_ORDER.join("|")} (with teleport) }`];
}

/**
 * What is wrong with a teleport swap: `"far"` (beyond `reach`, scene units; null: no limit), `"size"` (larger than `maxSize`; an
 * unknown size is not refused).
 * @param {{maxSize?: string}} rule
 * @param {{distance: number, reach: number|null, size?: string|null, sizes?: string[]}} facts
 * @returns {string[]}
 */
export function swapIssues(rule, { distance, reach=null, size=null, sizes=SIZE_ORDER }) {
  const issues = [];
  if ( Number.isFinite(reach) && Number.isFinite(distance) && (distance > reach + 1e-6) ) issues.push("far");
  const limit = rule?.maxSize ? sizes.indexOf(rule.maxSize) : -1;
  const own = size ? sizes.indexOf(size) : -1;
  if ( (limit >= 0) && (own >= 0) && (own > limit) ) issues.push("size");
  return issues;
}
