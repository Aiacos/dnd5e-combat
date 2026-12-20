/**
 * Lot F8-A: the wound that opens the `seesBloodied` window (Bloodthirst). Pure; Bloodied itself is read by the caller
 * (adapter/characters/bloodied.mjs, the one reader: threshold, 0 Hit Points counting, a corpse not).
 */

/**
 * Did this Hit Point change wound the creature, leave it Bloodied and not killed outright?
 * @param {{value: number}} before
 * @param {{value: number}} after
 * @param {{bloodied: boolean, survivesZero?: boolean}} options  `bloodied`: the creature is Bloodied after the wound; `survivesZero`: a
 *   creature at 0 that does not die (a character going down, a creature knocked out by non-lethal damage).
 * @returns {boolean}
 */
export function woundLeavesBloodied(before, after, { bloodied, survivesZero=false }) {
  if ( !before || !after || !(Number(after.value) < Number(before.value)) || !bloodied ) return false;
  return (Number(after.value) > 0) || survivesZero;
}
