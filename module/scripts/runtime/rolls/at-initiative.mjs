/**
 * At the first Initiative of a combatant (content key `atInitiative`, core/turn/at-initiative.mjs; Heroes of Faerûn lot F6). On the active GM,
 * when a combatant receives its first Initiative: each feature of the actor that carries a rule offers its activities to the one who decides
 * (the owner's player, else this GM) through the same question as `afterItem` (runtime/items/after-item.mjs, `askOwner`): the list of creatures
 * is the question itself, and the activity is used by dnd5e on that client (its uses, its card).
 *
 * What the owner answers is only a request (ARCHITECTURE §4): the GM checks the activity really was used (a new usage card of it since the
 * question) and recomputes who may be reached (`allowedFor`) before it gives anything — Heroic Inspiration (`inspires`) is given here, from
 * the creatures the GM accepts, never from the targets a client wrote on its card.
 */

import { atInitiativeRules, initiativeOfferDue, acceptedInitiativeAnswer } from "../../core/turn/at-initiative.mjs";
import { offeredActivities } from "../../core/items/after-item.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { allowedFor, usageCardsOf } from "../../adapter/items/after-item.mjs";
import { usesLeftFor } from "../../adapter/characters/inspiration.mjs";
import { levelHidden } from "../../adapter/engine/level-gate.mjs";
import { askOwner, wasUsed } from "../items/after-item.mjs";
import { giveHeroic } from "./heroic.mjs";
import { log } from "../shared.mjs";

/** The features of an actor that carry an `atInitiative` rule, with their rules. */
function carriers(actor) {
  return Array.from(actor.items).map(item => ({ item, rules: atInitiativeRules(contentOf(item).entry?.atInitiative) })).filter(c => c.rules.length);
}

/** The activities of a rule the actor can really take now (shown at its level, a use left): what is offered. */
function takeable(item, rule) {
  return offeredActivities(rule).filter(([id]) => {
    const activity = item.system.activities?.get(id);
    return activity && !levelHidden(activity) && (usesLeftFor(activity) > 0);
  });
}

/**
 * What the GM accepts of an answered offer, then what the rule gives: Heroic Inspiration to the creatures reached.
 * @returns {Promise<number>} The number of creatures that received Heroic Inspiration.
 */
async function settleAnswer(item, rule, use, answer, known) {
  const activity = item.system.activities?.get(answer?.activity);
  const accepted = activity ? acceptedInitiativeAnswer(rule, answer, allowedFor(activity, rule.offers[answer.activity], use)) : null;
  if ( !accepted ) { log(`${item.name}: the answer at Initiative names nothing the GM accepts — nothing given`); return 0; }
  if ( !await wasUsed(item, answer, use, known) ) { log(`${item.name}: ${answer.activity} answered as used, but no usage card of it appeared — nothing given`); return 0; }
  if ( accepted.tokens.length < (answer.tokens?.length ?? 0) ) log(`${item.name}: ${answer.tokens.length - accepted.tokens.length} creature(s) named by the answer refused (not legitimate for this offer)`);
  if ( !rule.inspires ) return 0;
  let given = 0;
  for ( const uuid of accepted.tokens ) {
    const target = fromUuidSync(uuid, { strict: false })?.actor;
    if ( target && await giveHeroic(target, item.name) ) given++;
  }
  return given;
}

/**
 * The offers of a combatant's first Initiative. Ends each rule with one line saying whether the offer was asked and how it ended: what the
 * bench waits on to say "nothing was offered".
 * @param {Combatant} combatant
 */
export async function offerAtInitiative(combatant) {
  const { actor, token } = combatant;
  if ( !actor || !token ) return;
  for ( const { item, rules } of carriers(actor) ) {
    for ( const rule of rules ) {
      if ( !initiativeOfferDue(rule, { statuses: Array.from(actor.statuses ?? []) }) ) { log(`${item.name}: not offered at Initiative (${actor.name} is Incapacitated)`); continue; }
      const offers = takeable(item, rule);
      if ( !offers.length ) { log(`${item.name}: not offered at Initiative (no use left, or hidden at this level)`); continue; }
      const known = new Set(usageCardsOf(actor).map(c => c.id));
      const use = { actor, item, token, targets: [] };
      log(`${item.name}: offered at Initiative to ${actor.name}`);
      const answer = await askOwner(actor, { actor: actor.uuid, item: item.uuid, name: item.name, token: token.uuid, targets: [],
        used: game.i18n.localize("DND5E.Initiative"), offers });
      const given = answer?.done ? await settleAnswer(item, rule, use, answer, known) : 0;
      log(`${item.name}: Initiative offer settled (${answer?.done ? "used" : "not used"}, ${given} given)`);
    }
  }
}

/** A later Initiative of a combatant that already has one (a re-roll, a correction): nothing is offered; said for each feature that would have. */
export function noteLaterInitiative(combatant) {
  if ( !combatant.actor ) return;
  for ( const { item } of carriers(combatant.actor) ) log(`${item.name}: not offered at Initiative (not the first Initiative of ${combatant.name})`);
}
