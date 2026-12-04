/**
 * Arcana family 4: reactions that turn a hit aside (`miss.ifSourceFails`, `deflect`: Instinctive Charm) — what is judged without
 * Foundry.
 *
 * Pure functions, no dependency on Foundry.
 */

/**
 * Does the reaction's `miss` hold? Without `ifSourceFails`, as soon as the reaction is taken; with it, only when the attacker's saving
 * throw against the reaction's activity is known and failed (an unread save: the attack stands).
 * @param {{ifSourceFails?: boolean, sourceSave?: {success?: boolean}|null}} facts
 * @returns {boolean}
 */
export function missHolds({ ifSourceFails=false, sourceSave=null }={}) {
  if ( !ifSourceFails ) return true;
  return sourceSave?.success === false;
}

/**
 * The creatures the deflected attack can land on: alive, within the attack's range of the attacker (`gap` ≤ `reach`, in squares),
 * other than the attacker and the reactor, in the order given.
 * @param {Array<{id: string, gap: number, alive: boolean}>} candidates
 * @param {{attacker: string, reactor: string, reach: number}} context
 * @returns {string[]}  Their ids.
 */
export function deflectTargets(candidates, { attacker, reactor, reach }) {
  if ( !(reach > 0) ) return [];
  return (candidates ?? []).filter(c => c && c.alive && (c.id !== attacker) && (c.id !== reactor) && Number.isFinite(c.gap) && (c.gap <= reach + 1e-6))
    .map(c => c.id);
}
