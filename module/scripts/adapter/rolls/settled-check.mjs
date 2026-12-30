/**
 * The total that counts of a check the engine rolls and judges itself (spec ROL-190; reported by Vaen, 2026-12-28). dnd5e gives the roll
 * back at once, while Heroic Inspiration, the roller's own dice and Bardic Inspiration are still being offered on it by the listeners of its
 * hook, which nobody waits for (runtime/router.mjs). Those listeners leave their work here (runtime/rolls/roll-bonus.mjs, the last of
 * them), before dnd5e gives the roll back; whoever judges the check reads `settledTotal` instead of the roll's own total.
 */

/** Roll → the promise of its total once everything offered after the die is answered. */
const held = new WeakMap();

/**
 * @param {Roll} roll
 * @param {Promise<number>} total  Once the offers are answered. Failed, or no number: the roll's own total counts.
 */
export function holdCheck(roll, total) {
  if ( roll ) held.set(roll, Promise.resolve(total).catch(() => null));   // silent: the router reports the failure
}

/**
 * @param {Roll[]|null} rolls  What dnd5e gave back; the first one is the check.
 * @returns {Promise<number|null>}  null without a roll.
 */
export async function settledTotal(rolls) {
  const roll = rolls?.[0];
  if ( !Number.isFinite(roll?.total) ) return null;
  const total = await held.get(roll);
  return Number.isFinite(total) ? total : roll.total;
}

/**
 * For the client that asks another one for a check, called before it asks: `total()` then reads the total on that check's card, null when no
 * die was rolled. A player who left with a question still open after their die: the die is on the table, it is not rolled again.
 * @param {Actor} actor
 * @param {number} target  The check's DC, carried by its roll.
 */
export function checkCards(actor, target) {
  const known = new Set(game.messages.keys());
  const isIts = m => !known.has(m.id) && (m.speaker?.actor === actor.id) && (m.rolls?.[0]?.options?.target === target);
  return { total: () => game.messages.contents.findLast(isIts)?.rolls[0].total ?? null };
}
