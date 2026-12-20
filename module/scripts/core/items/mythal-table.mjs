/**
 * Heroes of Faerun F8 (Mythal Touched, Mythal Ward): the d20 table the bearer rolls after its Reaction to a spell attack that hits it or to a
 * saving throw it fails against a spell. Pure: the outcome of a d20 total, the ability the feat increased, the damage scaling of the burst.
 * Played by runtime/items/mythal-table.mjs; content key `mythalTable` (core/content/keys-f8-mythal.mjs).
 */

/** The eight bands of the table, by the lowest total of each (1-2, 3-7, 8-10, 11-13, 14-17, 18-19, 20). */
const BANDS = Object.freeze([
  [20, "dissipate"], [18, "blaze"], [14, "armor"], [11, "stun"], [8, "gravity"], [3, "link"], [1, "burst"]
]);

/** The outcomes the engine plays; `link` (telepathic link) and `blaze` (objects on fire) stay with the GM. */
export const MYTHAL_OUTCOMES = Object.freeze(["burst", "link", "gravity", "stun", "armor", "blaze", "dissipate"]);
export const MYTHAL_GM_OUTCOMES = Object.freeze(["link", "blaze"]);

/** The abilities the feat may increase (its advancement locks the other three). */
export const MYTHAL_ABILITIES = Object.freeze(["int", "wis", "cha"]);

/**
 * The outcome of a d20 total on the table; null for a total outside 1-20 (an unreadable roll plays nothing).
 * @param {number} total
 * @returns {string|null}
 */
export function mythalOutcome(total) {
  const n = Math.trunc(Number(total));
  if ( !Number.isFinite(n) || (n < 1) || (n > 20) ) return null;
  return BANDS.find(([low]) => n >= low)[1];
}

/**
 * The ability the feat increased, which sets the DC of the table's saving throws: the one the advancement assigned a point to; with no
 * assignment readable (an item added without its advancement), the highest modifier of the three, Intelligence first on a tie.
 * @param {Record<string, number>|null} assignments  dnd5e's AbilityScoreImprovement `value.assignments`.
 * @param {Record<string, number>} mods              The creature's ability modifiers.
 * @returns {"int"|"wis"|"cha"}
 */
export function mythalAbility(assignments, mods={}) {
  const assigned = MYTHAL_ABILITIES.find(a => (Number(assignments?.[a]) || 0) > 0);
  if ( assigned ) return assigned;
  return MYTHAL_ABILITIES.reduce((best, a) => ((Number(mods[a]) || 0) > (Number(mods[best]) || 0)) ? a : best, MYTHAL_ABILITIES[0]);
}

const SLOT_KEY = /^system\.spells\.(?:spell[1-9]|pact)\.(value|spent)$/;

/**
 * The 20 (« the slot isn't expended »): the update that gives back the spell slot a usage card spent, from dnd5e's record of its consumption
 * (`system.deltas.actor`): the recorded change reversed on the caster's stored value. null when no slot was spent (a cantrip, a free cast).
 * @param {Array<{keyPath: string, delta: number}>|null|undefined} deltas
 * @param {(keyPath: string) => number} stored  The caster's stored value at a key path.
 * @param {((keyPath: string) => number)|null} [maxOf]  The slot's maximum for a `value` key path: the refund never goes above it.
 * @returns {Record<string, number>|null}
 */
export function slotRefund(deltas, stored, maxOf=null) {
  for ( const { keyPath, delta } of deltas ?? [] ) {
    const m = SLOT_KEY.exec(String(keyPath));
    const d = Number(delta) || 0;
    if ( !m || !((m[1] === "value") ? (d < 0) : (d > 0)) ) continue;
    let next = Math.max(0, (Number(stored(keyPath)) || 0) - d);
    const max = (m[1] === "value") ? Number(maxOf?.(keyPath)) : NaN;
    if ( Number.isFinite(max) ) next = Math.min(next, max);
    return { [keyPath]: next };
  }
  return null;
}

/**
 * The burst's damage: 1d8 times the level of the triggering spell. Its activity rolls 1d8 and scales by one die per step, so the usage
 * card's `system.scaling` is the level minus one; a cantrip (level 0) deals no damage: null, no burst (Q5, reading A).
 * @param {number} level
 * @returns {number|null}
 */
export function burstScaling(level) {
  const n = Math.trunc(Number(level) || 0);
  return (n >= 1) ? n - 1 : null;
}
