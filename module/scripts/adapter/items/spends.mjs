/**
 * The uses a card spent (Heroes of Faerun lot F7, brick 1: `afterItem.spends`), read in Foundry. dnd5e writes what an activity consumed on its
 * usage message (`system.deltas.item[<item id>] = [{ keyPath, delta }]`, dnd5e 6.1 `IndividualDeltaField.getDeltas`): a positive delta on
 * `system.uses.spent` is a use spent; a refund of the card (dnd5e's own button) sets `system.deltas` to null. What waits for the next paid
 * action (core/items/spend-pending.mjs) is a mark on the card that spent it, so a refunded or deleted card leaves nothing behind.
 */

import { MODULE_ID } from "../../constants.mjs";
import { identifierOf, contentOf } from "../content/content.mjs";
import { currentTurnKey, combatantFor, isOwnTurn } from "../turn/turn.mjs";
import { afterItemRules } from "../../core/items/after-item.mjs";
import { settleSpends, pendingHolds } from "../../core/items/spend-pending.mjs";

const SPENT_PATH = "system.uses.spent";

/** The identifiers of the items whose spending an item of the actor watches (`afterItem.spends.item`); empty for most actors. */
export function watchedBy(actor) {
  const out = new Set();
  for ( const item of actor?.items ?? [] ) for ( const rule of afterItemRules(contentOf(item).entry?.afterItem) ) if ( rule.spends ) out.add(rule.spends.item);
  return out;
}

/** The uses a usage message spent, by identifier of the item, only the watched ones; regained or refunded uses are not listed. */
export function spentOn(message, actor, watched) {
  const out = {};
  for ( const [itemId, deltas] of Object.entries(message?.system?.deltas?.item ?? {}) ) {
    const n = (deltas ?? []).filter(d => d.keyPath === SPENT_PATH).reduce((sum, d) => sum + (Number(d.delta) || 0), 0);
    const item = actor?.items?.get(itemId);
    if ( !item || !(n > 0) ) continue;
    const id = identifierOf(item).id;
    if ( watched.has(id) ) out[id] = (out[id] ?? 0) + n;
  }
  return out;
}

/** The cards of the actor whose uses wait now (their mark still holds, their consumption record is still there), and the sum of what they spent. */
export function waitingCards(actor, watched, except=null) {
  const when = { turn: currentTurnKey(), now: game.time?.worldTime ?? 0 };
  const cards = []; const spent = {};
  for ( const m of game.messages ) {
    if ( (m.type !== "usage") || (m === except) || (m.getAssociatedActor?.() !== actor) || !pendingHolds(m.getFlag(MODULE_ID, "spendWait"), when) ) continue;
    const own = spentOn(m, actor, watched);
    cards.push(m);
    for ( const [k, n] of Object.entries(own) ) spent[k] = (spent[k] ?? 0) + n;
  }
  return { cards, spent };
}

/**
 * Settles what a card spent with what waited, marks or releases the cards, and rends what the card counts now.
 * @param {{message?: ChatMessage|null, actor: Actor, paid?: string|null, castTime?: string|null}} use
 * @param {Set<string>} watched
 * @param {{own?: Object<string, number>, mayWait?: boolean}} [options]  `own`: the uses spent when the card does not hold them (a reroll in the spell).
 * @returns {Promise<Object<string, number>>}
 */
export async function settleUse(use, watched, { own=spentOn(use.message, use.actor, watched), mayWait=true }={}) {
  const waiting = waitingCards(use.actor, watched, use.message);
  const result = settleSpends({ own, waiting: waiting.spent, paid: use.paid ?? null, castTime: use.castTime ?? null });
  if ( result.wait && mayWait && use.message ) await use.message.setFlag(MODULE_ID, "spendWait", { turn: currentTurnKey(), at: game.time?.worldTime ?? 0 });
  if ( result.release ) for ( const card of waiting.cards ) await card.unsetFlag(MODULE_ID, "spendWait");
  return result.spent;
}

/** Is it the turn of this actor's creature in a combat (a reroll in a spell cast on someone else's turn is not the bearer's own turn)? */
export function onOwnTurn(actor) {
  const combatant = combatantFor(actor);
  return !combatant || isOwnTurn(combatant);
}

/** The uses spent on each watched item of the actor, by identifier: taken before a use that makes no card (Empowered Spell), read after. */
export function usesSnapshot(actor, watched) {
  const out = {};
  for ( const item of actor?.items ?? [] ) { const id = identifierOf(item).id; if ( watched.has(id) ) out[id] = Number(item.system?.uses?.spent) || 0; }
  return out;
}

/** What was spent since a snapshot, by identifier (only what went up). */
export function spentSince(actor, before) {
  const out = {};
  for ( const [id, now] of Object.entries(usesSnapshot(actor, new Set(Object.keys(before ?? {})))) ) if ( now > before[id] ) out[id] = now - before[id];
  return out;
}
