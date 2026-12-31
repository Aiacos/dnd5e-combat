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
 * @param {number|null} use.placed How many creatures were placed; null when dnd5e's placement returned nothing at all.
 * @param {boolean} use.notChosen  dnd5e asked which creature to summon (its compendium browser, summon by challenge rating) and got
 *                                 no answer. Without it, a placement that returned nothing was handed over to another listener.
 * @param {boolean} use.card       The use has its card.
 * @returns {"erase"|"applied"|"ignore"}
 */
export function summonOutcome({ summons=false, placed=null, notChosen=false, card=false }={}) {
  if ( !summons ) return "ignore";
  return (((placed === 0) || ((placed === null) && notChosen)) && card) ? "erase" : "applied";
}

/**
 * The teleportation of the caster that follows a use was aimed, or given up.
 * @param {object} use
 * @param {boolean} use.done     The creature teleported.
 * @param {boolean} use.onScene  The caster's token is on the scene shown.
 * @param {boolean} use.card     The card of the use still exists.
 * @param {string} use.type      The activity's type.
 * @param {boolean} [use.first]  §884: the rest of the activity follows the arrival (`teleport.targets`): given up, nothing happened.
 * @returns {"erase"|"applied"}
 */
export function teleportOutcome({ done=false, onScene=false, card=false, type="", first=false }={}) {
  return (!done && onScene && card && (first || TELEPORT_ONLY.has(type))) ? "erase" : "applied";
}

/**
 * A roll window of dnd5e closes.
 * @param {object} win
 * @param {boolean} win.action   The window rolls for an activity (not an ability check).
 * @param {boolean} win.engine   The damage window the engine opens after a hit or a failed save (§556): never given up.
 * @param {boolean} win.rolled   The roll was made: the roll's own hooks settle the use.
 * @param {boolean} win.byDelay  Closed by the table's delay, not by its user: the card keeps its roll button.
 * @param {boolean} win.pending  The use has a card with no die yet.
 * @param {boolean} win.chained  That card is one the engine chained itself for a use already applied (the next ray of a spell).
 * @param {boolean} win.vanilla  The use was made « without DAS »: dnd5e's alone.
 * @param {boolean} win.paid     Nothing is rolled, but its cost in Hit Points is due (TRN-171): the use stands, and its user is told why.
 * @returns {"erase"|"applied"|"paid"|"ignore"}
 */
export function closedRollWindow({ action=false, engine=false, rolled=false, byDelay=false, pending=false, chained=false, vanilla=false, paid=false }={}) {
  if ( !action || engine || rolled || vanilla ) return "ignore";
  if ( paid && !byDelay && !chained ) return "paid";
  return (byDelay || !pending || chained) ? "applied" : "erase";
}

/**
 * Is a use still « before any roll »: no die of it rolled, nothing of it on the scene? The engine's record (`resolution`) is not
 * written at every automation level, and comes later on a player's screen: what this screen saw, and the rolls the chat holds for
 * the card, count as much.
 * @param {object} use
 * @param {boolean} use.noted      This screen noted the use as applied (a die rolled here, an area placed).
 * @param {boolean} use.rollInChat A roll attached to the card is in the chat.
 * @param {object|null} use.resolution  The engine's record on the card, if any.
 * @param {boolean} use.costPaid   Its cost in Hit Points is due or paid (TRN-171): what it took is never given back, so the use stands.
 * @returns {boolean}
 */
export function nothingRolledYet({ noted=false, rollInChat=false, resolution=null, costPaid=false }={}) {
  if ( noted || rollInChat || costPaid ) return false;
  if ( !resolution ) return true;
  return !resolution.attack && !resolution.damageRoll && !resolution.targets?.some(t => t.save && (t.save.total !== null));
}

/**
 * Is a paid use applied as soon as it has its card, whatever is still asked? Its area is on the scene — also when it covers
 * nobody, and when it is already gone again (an instantaneous area).
 * @param {object} use
 * @param {number} use.placed     Regions placed before the payment (runtime/areas/placed-first.mjs).
 * @param {number} use.templates  Areas dnd5e placed itself after the payment.
 * @param {boolean} use.aimed     The engine aimed its area before the use (Cone, Line, wall) and places it as it is used.
 * @param {boolean} use.onSelf    The engine places its area on its user as it is used (§47).
 * @returns {boolean}
 */
export function appliedOnceUsed({ placed=0, templates=0, aimed=false, onSelf=false }={}) {
  return (placed > 0) || (templates > 0) || aimed || onSelf;
}
