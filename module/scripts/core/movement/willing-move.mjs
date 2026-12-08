/**
 * Willing movement (moment `movesWillingly`, §594): the bearer of an effect takes something when it moves of its own accord a given
 * distance while it carries the effect — then, usually, the effect ends.
 *
 * What counts as willing. Foundry V14 marks a movement action `teleport: true` when the token is set down rather than walked
 * (`displace`, `blink`; client/config.mjs). Every movement the engine forces on a creature goes through one of those: pushes and
 * pulls (`pushAway`), a rider carried by its mount, a grappled creature dragged, a swallowed one, banishment, a teleport by someone
 * else. Walking, flying, swimming, climbing, crawling, burrowing and jumping are not teleport actions: they count. Two engine moves
 * are made with `displace` and are still the creature's own: a climb onto a ledge and a change of altitude while flying — the
 * adapter flags them as self-propelled. A teleport the creature makes itself (a spell) does not count either: a teleport is not a
 * movement through space (decision noted in §594, to be confirmed by the user).
 *
 * How it is measured. Along the path really travelled, segment by segment (3D, in the grid's unit), cumulated over the life of the
 * effect: two moves of 5 ft each reach a 10 ft threshold. The threshold is a rule constant written with its unit and converted —
 * never compared raw.
 *
 * Pure functions, no Foundry global.
 */

import { convertLength } from "./units.mjs";

export const WILLING_MOVE_MOMENT = "movesWillingly";

/**
 * The segments of a movement that the creature made of its own accord.
 * @param {Array<{distance: number, teleport: boolean, selfPropelled?: boolean}>} segments   one per waypoint reached
 * @returns {number}   the willing distance, in the unit of the segments
 */
export function willingDistance(segments=[]) {
  let total = 0;
  for ( const s of segments ) {
    if ( !(Number(s?.distance) > 0) ) continue;
    if ( s.teleport && !s.selfPropelled ) continue;
    total += Number(s.distance);
  }
  return total;
}

/**
 * The willing distance an effect has seen so far, plus this movement, and whether the threshold is now reached.
 * @param {{value: number, units: string}|null} before    what the effect had recorded (null: nothing yet)
 * @param {{value: number, units: string}} added          this movement's willing distance, in the grid's unit
 * @param {{value: number, units: string}} threshold      the declaration's `distance`
 * @param {Record<string, number>} factors                length units → feet (core/movement/units.mjs)
 * @returns {{moved: {value: number, units: string}, reached: boolean}}   `moved` in the threshold's unit
 */
export function accrueWillingMove(before, added, threshold, factors) {
  const units = threshold.units;
  const prior = before && Number.isFinite(before.value) ? convertLength(before.value, before.units ?? units, units, factors) : 0;
  const now = (Number(added?.value) > 0) ? convertLength(added.value, added.units ?? units, units, factors) : 0;
  const value = prior + now;
  // Floating point only: 1.5 m three times is 4.5 m, not 4.499999.
  return { moved: { value, units }, reached: (now > 0) && (value + 1e-6 >= threshold.value) };
}

/** The errors of a declaration's `distance` (a positive length with a known unit). */
export function distanceErrors(distance, at) {
  const ok = distance && (typeof distance === "object") && Number.isFinite(distance.value) && (distance.value > 0)
    && (typeof distance.units === "string") && !!distance.units;
  return ok ? [] : [`${at}.distance: { value: positive number, units: "ft" | "m" | … }`];
}
