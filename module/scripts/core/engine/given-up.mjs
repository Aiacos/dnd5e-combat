/**
 * #532 (owner's decision of 2026-12-30): what happens to a paid use when its user gives up what dnd5e only asks after the payment —
 * pure decisions, read by runtime/engine/given-up.mjs. Each answers "erase" (the use is taken back: nothing of it happened),
 * "applied" (the use stands; the Concentration it replaced may end now) or "ignore" (not this rule's business).
 */

/** Activities whose only effect is the teleportation: given up, nothing of the use happened. One that also rolls keeps its use. */
const TELEPORT_ONLY = new Set(["teleport", "utility"]);

/**
 * A summon's use has just finished.
 * @param {object} use
 * @param {boolean} use.summons    A summon activity that was to place its creatures.
 * @param {number|null} use.placed How many creatures were placed; null when the placement was handed over to another listener.
 * @param {boolean} use.card       The use has its card.
 * @returns {"erase"|"applied"|"ignore"}
 */
export function summonOutcome({ summons=false, placed=null, card=false }={}) {
  if ( !summons ) return "ignore";
  return ((placed === 0) && card) ? "erase" : "applied";
}

/**
 * The teleportation of the caster that follows a use was aimed, or given up.
 * @param {object} use
 * @param {boolean} use.done     The creature teleported.
 * @param {boolean} use.onScene  The caster's token is on the scene shown.
 * @param {boolean} use.card     The card of the use still exists.
 * @param {string} use.type      The activity's type.
 * @returns {"erase"|"applied"}
 */
export function teleportOutcome({ done=false, onScene=false, card=false, type="" }={}) {
  return (!done && onScene && card && TELEPORT_ONLY.has(type)) ? "erase" : "applied";
}

/**
 * A roll window of dnd5e closes.
 * @param {object} win
 * @param {boolean} win.action   The window rolls for an activity (not an ability check).
 * @param {boolean} win.engine   The damage window the engine opens after a hit or a failed save (§556): never given up.
 * @param {boolean} win.rolled   The roll was made: the roll's own hooks settle the use.
 * @param {boolean} win.byDelay  Closed by the table's delay, not by its user: the card keeps its roll button.
 * @param {boolean} win.pending  The use has a card with no die yet.
 * @returns {"erase"|"applied"|"ignore"}
 */
export function closedRollWindow({ action=false, engine=false, rolled=false, byDelay=false, pending=false }={}) {
  if ( !action || engine || rolled ) return "ignore";
  return (byDelay || !pending) ? "applied" : "erase";
}
