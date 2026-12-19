/**
 * The ally Reaction window of `afterItem` (core/items/ally-reaction.mjs), read in Foundry by the GM: who received the die, whether that
 * creature can react and who decides for it, and whether the creature carries the die's effect.
 */

import { combatantFor } from "../turn/turn.mjs";
import { reactionState } from "../engine/reactions.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { rollerFor } from "../spells/concentration.mjs";

/** The token the item used was used on (the first target of its usage card), when it is another creature than the bearer. */
export function recipientOf(use) {
  const token = use.targets?.[0] ?? null;
  if ( !token?.actor || (token === use.token) || (token.actor === use.actor) ) return null;
  return token;
}

/** Does this creature carry an effect of the item used (the Inspired effect the die gives)? The proof it really received the die. */
export function carriesEffectOf(token, item) {
  return Array.from(token?.actor?.effects ?? []).some(e => originItemOf(e)?.uuid === item.uuid);
}

/**
 * What the GM needs to know about the creature's Reaction: in a combat, still has it, can react at all, and who decides for it.
 * @returns {{inCombat: boolean, hasReaction: boolean, blocked: boolean, controller: "player"|"gm"|"absent", userId: string|null}}
 */
export function allyState(token) {
  const actor = token.actor;
  const { reactionAvailable, incapacitated } = reactionState(actor);
  const userId = rollerFor(actor);
  const controller = (userId && (userId !== game.user.id)) ? "player" : ((actor.hasPlayerOwner && !userId) ? "absent" : "gm");
  return { inCombat: !!combatantFor(actor), hasReaction: reactionAvailable, blocked: incapacitated, controller, userId };
}

