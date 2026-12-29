/**
 * Link between a caster and a creature (SPEC §16.43, `tether` key of core/content/content.mjs): Witch Bolt — "on each of your
 * subsequent turns, you can take a Bonus Action to deal 1d12 Lightning damage to the target automatically, even if
 * the first attack missed; the spell ends if the target is ever outside the spell's range or if it has Total Cover from
 * you". Pure functions.
 */

/**
 * Does the link break? "its range": beyond `maxRange` (same unit as `distance`); "Total Cover".
 * @param {{distance: number|null, maxRange: number|null, totalCover: boolean}} state
 * @returns {"range"|"cover"|null}
 */
export function tetherBreak({ distance, maxRange, totalCover }) {
  if ( Number.isFinite(distance) && Number.isFinite(maxRange) && (distance > maxRange + 1e-6) ) return "range";
  if ( totalCover ) return "cover";
  return null;
}
