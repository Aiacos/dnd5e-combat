/**
 * After the use of an item (core/items/after-item.mjs, rule key `strikes`): each creature the bearer chose may take an attack by its Reaction.
 * Played the Commander's Strike way (runtime/characters/maneuver-dice.mjs, §90): the order is noted in the creature's turn budget (`commanded`)
 * and its next weapon or Unarmed Strike this turn is paid by its Reaction (runtime/turn/turn.mjs, `monkRequest`); the order is spent by that
 * attack, and lapses with the turn it was given in. On the active GM, for creatures the GM itself validated (`acceptedAnswer`).
 *
 * An approximation: the text says "immediately" and the attack is not forced at once, it is kept for the rest of the bearer's turn.
 * The other option of the text (a move of half the Speed) is not ported: it is the GM's.
 */

import { combatantFor, readBudget, writeBudget, currentTurnKey } from "../../adapter/turn/turn.mjs";
import { log, loc, locEsc, notice, say } from "../shared.mjs";

/**
 * Orders an attack by the Reaction of each creature that can still take one.
 * @param {Item} item  The feature that gives the order (its card speaks).
 * @param {Actor} bearer
 * @param {string[]} uuids  The creatures chosen, as the GM accepted them (token uuids).
 * @returns {Promise<string[]>}  The names of the creatures that got the order.
 */
export async function orderStrikes(item, bearer, uuids) {
  const ordered = [];
  for ( const uuid of uuids ) {
    const token = fromUuidSync(uuid, { strict: false });
    const combatant = token?.actor ? combatantFor(token.actor) : null;
    if ( !combatant ) { log(`${item.name}: ${token?.name ?? uuid} is not in the combat, no order`); continue; }
    const budget = readBudget(combatant);
    if ( !((budget.reaction ?? 0) >= 1) ) { log(`${item.name}: ${token.name} has no Reaction left, not ordered`); continue; }
    await writeBudget(combatant, { ...budget, commanded: { turn: currentTurnKey(), by: bearer.uuid } });
    notice(token, loc("Rally.Ordre", { item: item.name }), "gain");
    log(`${item.name}: ${token.name} can attack with its Reaction`);
    ordered.push(token.name);
  }
  if ( ordered.length ) await say({ actor: bearer }, locEsc(ordered.length === 1 ? "Rally.CarteUne" : "Rally.Carte", { item: item.name, names: ordered.join(", ") }), { orderedStrikes: ordered });
  return ordered;
}
