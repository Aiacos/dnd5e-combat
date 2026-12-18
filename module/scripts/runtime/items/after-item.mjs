/**
 * After the use of an item (content key `afterItem`, core/items/after-item.mjs; Heroes of Faerun lot F4). On the active GM, at the usage
 * message of an item (and after the Core's own Divine Smite, which makes none): each feature of the actor that carries a matching rule
 * offers its activities to the one who decides (runtime/items/after-item-offer.mjs). The activity's use is dnd5e's, on that player's
 * client: its consumption (Channel Divinity, Bardic Inspiration, its own uses) is paid there, its card and animation shown to everyone.
 */

import { MODULE_ID } from "../../constants.mjs";
import { afterItemRules, afterItemMatches, offeredActivities } from "../../core/items/after-item.mjs";
import { startsCast } from "../../core/spells/after-cast.mjs";
import { spentThisTurn } from "../../core/turn/once-per-turn.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";
import { useOfMessage } from "../../adapter/items/after-item.mjs";
import { placeItemEffect, placeRemoteEffect } from "../../adapter/effects/effects.mjs";
import { currentTurnKey } from "../../adapter/turn/turn.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { logQuiet } from "../../quiet.mjs";
import { AFTER_ITEM_QUERY, handleAfterItem } from "./after-item-offer.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

/** The whole offer (question, creatures, aim) is one query: long enough for a player to read, tick and aim. */
const OFFER_TIMEOUT = 240000;

/** Asks the one who decides (the owner's player, else this GM) and rends `{ done }`. */
async function askOwner(actor, payload) {
  const userId = rollerFor(actor);
  if ( userId && (userId !== game.user.id) ) {
    try {
      return await queryPlayer(game.users.get(userId), AFTER_ITEM_QUERY, payload, { timeout: OFFER_TIMEOUT, actor, label: waitLabel("Choix", { item: payload.name }) });
    } catch(err) { console.warn(`${MODULE_ID} | ${payload.name} for ${actor.name}: no answer from the player`, err); }
  }
  return handleAfterItem(payload);
}

/** The effects of the activity used, placed (by the GM) on the creatures it was used on: what dnd5e leaves to the card for a check or a utility. */
async function placeEffectsOf(item, answer) {
  const activity = item.system.activities?.get(answer.activity);
  for ( const uuid of answer.tokens ) {
    const target = fromUuidSync(uuid, { strict: false })?.actor;
    for ( const ref of Array.from(activity?.effects ?? []) ) {
      const id = ref._id ?? ref.id;
      // An effect of the item, or a compendium effect the activity points to (dnd5e 6.1 « remote » effect: the common Invisible).
      const placed = !target ? null : (ref.uuid ? await placeRemoteEffect(item, ref.uuid, target) : (id ? await placeItemEffect(item, id, target) : null));
      if ( placed ) log(`${item.name}: "${placed.name}" placed on ${target.name}`);
    }
  }
}

/**
 * The offers a use triggers.
 * @param {{id: string, activity: string|null, castTime: string|null, item: Item, actor: Actor, token: TokenDocument|null, targets: TokenDocument[]}} use
 */
export async function afterItemFor(use) {
  for ( const item of Array.from(use.actor.items) ) {
    for ( const rule of afterItemRules(contentOf(item).entry?.afterItem) ) {
      if ( !afterItemMatches(rule, use) ) continue;
      const mark = `afterItemTurn.${identifierOf(item).id}`;
      if ( rule.oncePerTurn && spentThisTurn(use.actor.getFlag(MODULE_ID, mark), currentTurnKey()) ) { log(`${item.name}: already offered this turn`); continue; }
      const answer = await askOwner(use.actor, { actor: use.actor.uuid, item: item.uuid, name: item.name, token: use.token?.uuid ?? null,
        targets: use.targets.map(t => t.uuid), used: use.item.name, offers: offeredActivities(rule) });
      if ( answer?.done && rule.places?.includes(answer.activity) ) await placeEffectsOf(item, answer).catch(err => log(`${item.name}: effects not placed (${err.message})`));
      const key = currentTurnKey();
      if ( answer?.done && rule.oncePerTurn && key ) await use.actor.setFlag(MODULE_ID, mark, key).catch(logQuiet);
    }
  }
}

export function registerAfterItem() {
  CONFIG.queries[AFTER_ITEM_QUERY] = handleAfterItem;   // on every client: the owner's player answers
  route("createChatMessage", message => {
    if ( (message.type !== "usage") || !startsCast(message.flags?.[MODULE_ID]) ) return;
    const use = useOfMessage(message);
    if ( !use ) return;
    return enqueue(`after-item:${message.id}`, () => afterItemFor(use));
  }, { executor: true, label: "after the use of an item: nothing offered" });
}
