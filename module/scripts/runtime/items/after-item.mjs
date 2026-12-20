/**
 * After the use of an item (content key `afterItem`, core/items/after-item.mjs; Heroes of Faerun lot F4). On the active GM, at the usage
 * message of an item (and after the Core's own Divine Smite, which makes none): each feature of the actor that carries a matching rule
 * offers its activities to the one who decides (runtime/items/after-item-offer.mjs). The activity's use is dnd5e's, on that player's
 * client: its consumption (Channel Divinity, Bardic Inspiration, its own uses) is paid there, its card and animation shown to everyone.
 */

import { MODULE_ID } from "../../constants.mjs";
import { afterItemRules, afterItemMatches, offeredActivities, acceptedAnswer, costPaid, whoAnswers, usedSince } from "../../core/items/after-item.mjs";
import { startsCast } from "../../core/spells/after-cast.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { useOfMessage, allowedFor, usageCardsOf } from "../../adapter/items/after-item.mjs";
import { watchedBy, spentOn, waitingCards, settleUse, onOwnTurn } from "../../adapter/items/spends.mjs";
import { combatantFor } from "../../adapter/turn/turn.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { queryPlayer, waitLabel } from "../../adapter/table/player-wait.mjs";
import { logQuiet } from "../../quiet.mjs";
import { AFTER_ITEM_QUERY, handleAfterItem } from "./after-item-offer.mjs";
import { orderStrikes } from "./after-item-orders.mjs";
import { placeEffectsOf } from "./after-item-effects.mjs";
import { ALLY_REACTION_QUERY, offerToAlly } from "./ally-reaction.mjs";
import { handleAllyReaction } from "./ally-reaction-window.mjs";
import { enqueue } from "../queue.mjs";
import { route } from "../router.mjs";
import { log, sleep } from "../shared.mjs";

/** The whole offer (question, creatures, aim) is one query: long enough for a player to read, tick and aim. */
const OFFER_TIMEOUT = 240000;

/**
 * Asks the one who decides (the owner's player, else this GM) and rends `{ done }`, or null. A player who was asked and did not answer
 * (timeout, disconnection, an error after the activity may have run on his client) is not replaced by this GM: the use could be spent twice.
 */
export async function askOwner(actor, payload) {
  const userId = rollerFor(actor);
  if ( whoAnswers(userId, game.user.id) === "here" ) return handleAfterItem(payload);
  try {
    return await queryPlayer(game.users.get(userId), AFTER_ITEM_QUERY, payload, { timeout: OFFER_TIMEOUT, actor, label: waitLabel("Choix", { item: payload.name }) });
  } catch(err) {
    log(`${payload.name} for ${actor.name}: no answer from the player, nothing done (${err.message})`);
    logQuiet(err);
    return whoAnswers(userId, game.user.id, true) === "stop" ? null : handleAfterItem(payload);
  }
}

/** How long a usage card waits for the spending the engine writes on it (runtime/turn/turn.mjs). */
const SPENT_WAIT_MS = 3000;

/** The cost a use really took in a combat (the card's recorded spending), or null: no combat, or none recorded. */
async function paidOf(use) {
  if ( !use.message || !combatantFor(use.actor) ) return null;
  let spent = use.message.getFlag(MODULE_ID, "spent");
  for ( let waited = 0; !spent && (waited < SPENT_WAIT_MS); waited += 100 ) { await sleep(100); spent = use.message.getFlag(MODULE_ID, "spent"); }
  return costPaid(spent);
}

/** How long the GM waits for the usage card of an answered activity to reach it. */
const CARD_WAIT_MS = 3000;

/** Did the activity the answer names really get used (a usage card of it appeared since the question)? */
export async function wasUsed(item, answer, use, known) {
  for ( let waited = 0; ; waited += 100 ) {
    if ( usedSince(usageCardsOf(use.actor), known, { item: item.uuid, activity: answer.activity }) ) return true;
    if ( waited >= CARD_WAIT_MS ) return false;
    await sleep(100);
  }
}

/** What the GM places of the player's answer: only what it finds legitimate itself, never what the client names (core/items/after-item.mjs, `acceptedAnswer`). */
async function placeAnswered(item, rule, use, answer, known) {
  const activity = item.system.activities?.get(answer?.activity);
  const accepted = activity ? acceptedAnswer(rule, answer, allowedFor(activity, rule.offers[answer.activity], use)) : null;
  if ( !accepted ) return;
  if ( !await wasUsed(item, answer, use, known) ) { log(`${item.name}: ${answer.activity} answered as used, but no usage card of it appeared — nothing placed`); return; }
  if ( accepted.tokens.length < (answer.tokens?.length ?? 0) ) log(`${item.name}: ${(answer.tokens.length - accepted.tokens.length)} creature(s) named by the answer refused (not legitimate for this offer)`);
  if ( rule.strikes?.includes(answer.activity) ) await orderStrikes(item, use.actor, accepted.tokens).catch(err => log(`${item.name}: no order given (${err.message})`));
  if ( rule.places?.includes(answer.activity) ) await placeEffectsOf(item, accepted).catch(err => log(`${item.name}: effects not placed (${err.message})`));
  // The creature that received the die may use its own Reaction (the GM asks it, about a creature the GM read itself).
  if ( rule.ally && (rule.ally.activity === answer.activity) ) await offerToAlly(item, rule, use).catch(err => { logQuiet(err); log(`${item.name}: the ally window failed (${err.message})`); });
}

/**
 * Lot F7 (brick 1): the uses this card spent, with the ones that waited for an Action or a Bonus Action (core/items/spend-pending.mjs). Only for
 * an actor with an item that watches a spend (`afterItem.spends`): any other actor is left alone, no mark, no write. Run under the actor's own
 * queue key, so two cards of the same turn (a Metamagic option, then the spell) are settled in the order they were made.
 */
export async function settleSpendsOf(use) {
  const watched = watchedBy(use.actor);
  if ( !watched.size || !use.message ) return;
  // Term 3 (on his own turn): in a combat, what is spent outside the bearer's turn counts for nothing, waits for nothing, and releases nothing.
  if ( !onOwnTurn(use.actor) ) { use.spent = {}; return; }
  const own = spentOn(use.message, use.actor, watched);
  if ( !Object.keys(own).length && !waitingCards(use.actor, watched, use.message).cards.length ) { use.spent = {}; return; }
  use.paid ??= await paidOf(use);
  use.spent = await settleUse(use, watched, { own });
}

/**
 * The offers a use triggers. Ends with one line telling how many offers were asked: what the bench waits on to say "nothing was offered".
 * @param {{id: string, activity: string|null, castTime: string|null, item: Item, actor: Actor, token: TokenDocument|null, targets: TokenDocument[], message?: ChatMessage}} use
 */
export async function afterItemFor(use) {
  let asked = 0;
  for ( const item of Array.from(use.actor.items) ) {
    for ( const rule of afterItemRules(contentOf(item).entry?.afterItem) ) {
      if ( !afterItemMatches({ ...rule, castTime: undefined }, use) ) continue;
      // The cost really paid (a combat's recorded spending) is read only for a rule that asks for one.
      if ( rule.castTime && (use.paid === undefined) ) use.paid = await paidOf(use);
      if ( !afterItemMatches(rule, use) ) { log(`${item.name}: not offered after ${use.item.name} (paid: ${use.paid ?? use.castTime})`); continue; }
      asked++;
      const known = new Set(usageCardsOf(use.actor).map(c => c.id));
      const answer = await askOwner(use.actor, { actor: use.actor.uuid, item: item.uuid, name: item.name, token: use.token?.uuid ?? null,
        targets: use.targets.map(t => t.uuid), used: use.item.name, offers: offeredActivities(rule), ask: rule.ask !== false });
      if ( answer?.done ) await placeAnswered(item, rule, use, answer, known);
    }
  }
  log(`after ${use.item.name}: ${asked} offer(s) asked`);
}

/**
 * Points spent in the middle of a spell, with no card of their own (Empowered Spell's rerolls): they count for that spell, so the offers the
 * spell's card could not make (it came before the spend) are asked now, about the same card.
 * @param {Actor} actor
 * @param {ChatMessage|null} card  The usage card of the spell.
 * @param {Object<string, number>} spent  The uses spent, by item identifier.
 */
export function afterSpendInSpell(actor, card, spent) {
  if ( !card || !Object.keys(spent ?? {}).length || !onOwnTurn(actor) ) return;
  const use = useOfMessage(card);
  const watched = watchedBy(actor);
  if ( !use || (use.actor !== actor) || !Object.keys(spent).some(id => watched.has(id)) ) return;
  // Queued, not awaited: the offer waits for a player's answer and must not hold the damage back.
  enqueue(`spends:${actor.id}`, async () => {
    use.paid = await paidOf(use);
    use.spent = await settleUse(use, watched, { own: spent, mayWait: false });
  }).then(() => enqueue(`after-item:${card.id}:spent`, () => afterItemFor(use)))
    .catch(err => { logQuiet(err); log(`after the points spent in ${use.item.name}: ${err.message}`); });
}

export function registerAfterItem() {
  CONFIG.queries[AFTER_ITEM_QUERY] = handleAfterItem;
  CONFIG.queries[ALLY_REACTION_QUERY] = handleAllyReaction;   // on every client: the owner's player answers
  route("createChatMessage", message => {
    if ( (message.type !== "usage") || !startsCast(message.flags?.[MODULE_ID]) ) return;
    const use = useOfMessage(message);
    if ( !use ) return;
    return enqueue(`spends:${use.actor.id}`, () => settleSpendsOf(use)).then(() => enqueue(`after-item:${message.id}`, () => afterItemFor(use)));
  }, { executor: true, label: "after the use of an item: nothing offered" });
}
