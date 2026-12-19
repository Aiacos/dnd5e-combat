/**
 * The uses a card spent (Heroes of Faerun lot F7, brick 1: `afterItem.spends`), read in Foundry. dnd5e writes what an activity consumed on its
 * usage message (`system.deltas.item[<item id>] = [{ keyPath, delta }]`, dnd5e 6.1 `IndividualDeltaField.getDeltas`): a positive delta on
 * `system.uses.spent` is a use spent. The waiting spends of an actor (core/items/spend-pending.mjs) live in one flag on it.
 */

import { MODULE_ID } from "../../constants.mjs";
import { identifierOf } from "../content/content.mjs";
import { currentTurnKey } from "../turn/turn.mjs";
import { settleSpends } from "../../core/items/spend-pending.mjs";

const SPENT_PATH = "system.uses.spent";

/** The uses a usage message spent, by identifier of the item (`{ "font-of-magic": 2 }`); regained uses are not listed. */
export function spentOn(message, actor) {
  const out = {};
  for ( const [itemId, deltas] of Object.entries(message?.system?.deltas?.item ?? {}) ) {
    const n = (deltas ?? []).filter(d => d.keyPath === SPENT_PATH).reduce((sum, d) => sum + (Number(d.delta) || 0), 0);
    const item = actor?.items?.get(itemId);
    if ( item && (n > 0) ) { const id = identifierOf(item).id; out[id] = (out[id] ?? 0) + n; }
  }
  return out;
}

/**
 * Settles what a card spent with what waited on the actor, writes the new waiting mark, and rends what the card counts now.
 * @param {{message?: ChatMessage, actor: Actor, paid?: string|null, castTime?: string|null}} use
 * @param {Object<string, number>} [own]  The uses it spent; read from its message when omitted.
 * @returns {Promise<Object<string, number>>}
 */
export async function settleUse(use, own=spentOn(use.message, use.actor)) {
  const mark = use.actor.getFlag(MODULE_ID, "spendMark") ?? null;
  if ( !mark && !Object.keys(own).length ) return {};
  const now = game.time?.worldTime ?? 0;
  const result = settleSpends({ own, mark, paid: use.paid ?? null, castTime: use.castTime ?? null }, { turn: currentTurnKey(), now });
  if ( JSON.stringify(result.mark) !== JSON.stringify(mark) ) {
    await (result.mark ? use.actor.setFlag(MODULE_ID, "spendMark", result.mark) : use.actor.unsetFlag(MODULE_ID, "spendMark"));
  }
  return result.spent;
}

/** The uses spent on each item of the actor that has uses, by identifier: taken before a use that makes no card (Empowered Spell), read after. */
export function usesSnapshot(actor) {
  const out = {};
  for ( const item of actor?.items ?? [] ) if ( Number(item.system?.uses?.max) ) out[identifierOf(item).id] = Number(item.system.uses.spent) || 0;
  return out;
}

/** What was spent since a snapshot, by identifier (only what went up). */
export function spentSince(actor, before) {
  const out = {};
  for ( const [id, now] of Object.entries(usesSnapshot(actor)) ) if ( now > (before?.[id] ?? now) ) out[id] = now - before[id];
  return out;
}
