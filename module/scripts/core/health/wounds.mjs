/**
 * Lot F8-A: the wound that opens the `seesBloodied` window (Bloodthirst). Pure.
 */

import { isBloodiedHp } from "../characters/feats.mjs";

/**
 * Did this Hit Point change wound the creature, leave it Bloodied (0 counts) and not killed outright?
 * @param {{value: number}} before
 * @param {{value: number}} after
 * @param {{max: number, survivesZero?: boolean}} options  `survivesZero`: a creature at 0 that does not die (a character going down).
 * @returns {boolean}
 */
export function woundLeavesBloodied(before, after, { max, survivesZero=false }) {
  if ( !before || !after || !(Number(after.value) < Number(before.value)) ) return false;
  if ( !isBloodiedHp({ value: Number(after.value), effectiveMax: max }) ) return false;
  return (Number(after.value) > 0) || survivesZero;
}
