/**
 * #532 (owner's rule of 2026-12-31: nothing is spent before the use is applied) — when is an enchantment that lasts one casting
 * (`enchantmentSpent`) spent by a use the engine writes no resolution for? Pure decision, read by runtime/items/spent-enchantments.mjs.
 */

/** Activities whose user is still asked something once the card is posted: a roll window, a creature to place, an arrival to choose. */
const ASKS_AFTER = new Set(["attack", "damage", "heal", "summon", "teleport"]);
/** Beyond that, a use can no longer be given up (`PENDING_MS`, runtime/engine/cancel.mjs). */
export const GIVEN_UP_UNTIL_MS = 300000;

/**
 * @param {object} use
 * @param {boolean} use.card        Its card is still in the chat: a use given up is erased.
 * @param {boolean} use.resolution  The engine resolves it: the end of the resolution spends the enchantment.
 * @param {string} use.type         The activity's type.
 * @param {boolean} use.rolled      A die of this use is in the chat.
 * @param {number} use.age          Milliseconds since the card.
 * @returns {"leave"|"wait"|"spend"}  `wait`: it may still be given up, look again later.
 */
export function spendStep({ card=false, resolution=false, type="", rolled=false, age=0 }={}) {
  if ( !card || resolution ) return "leave";
  return (ASKS_AFTER.has(type) && !rolled && (age < GIVEN_UP_UNTIL_MS)) ? "wait" : "spend";
}
