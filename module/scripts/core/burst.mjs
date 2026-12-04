/**
 * Bursts (SPEC §16.19, content key `burst`): what the explosion does around the creature it starts from. Pure.
 *
 * Arcana lot 9 (Detonate): `excludesOrigin` — the creature the burst starts from is not caught by it (« each creature in a 60-foot
 * Emanation originating from the target (not including the target) »); `fallenDisadvantage` — the creatures caught make the sister
 * activity's saving throw with Disadvantage when the activity that set the burst off reduced that creature to 0 Hit Points.
 */

/**
 * The tokens caught by the burst, the creature it starts from left out with `excludesOrigin`.
 * @template T
 * @param {T[]} caught         The creatures within the radius, the origin included.
 * @param {T} origin           The creature the burst starts from.
 * @param {{excludesOrigin?: boolean}} rule
 * @returns {T[]}
 */
export function burstCaught(caught, origin, rule) {
  return (rule?.excludesOrigin === true) ? caught.filter(t => t !== origin) : caught;
}

/**
 * The save mode given to each creature caught (`flags.dnd5e-combat.targetModes` of the burst's usage card, core/target-modes.mjs):
 * Disadvantage for all of them when the rule asks for it and the origin fell, else none.
 * @param {string[]} tokenUuids
 * @param {{fallenDisadvantage?: boolean}} rule
 * @param {{fell: boolean}} state     Did the activity that set the burst off reduce the origin to 0 Hit Points?
 * @returns {Array<{token: string, mode: "disadvantage"}>}
 */
export function burstSaveModes(tokenUuids, rule, { fell }) {
  if ( (rule?.fallenDisadvantage !== true) || !fell ) return [];
  return tokenUuids.map(token => ({ token, mode: "disadvantage" }));
}
