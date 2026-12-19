/**
 * The swap of places of a Help action (core/turn/help-swap.mjs), read in Foundry by the GM: the feature that carries the rule, and the creatures
 * around the bearer with the facts the pure decision needs.
 */

import { contentOf } from "../content/content.mjs";
import { distanceBetween } from "./turn.mjs";
import { areAllies } from "../table/factions.mjs";
import { lengthIn } from "../movement/units.mjs";
import { INCAPACITATING } from "../../core/effects/conditions.mjs";
import { swapCandidates } from "../../core/turn/help-swap.mjs";

/** The `helpSwap` rule an actor's features carry, with the feature: `{ item, rule }`, or null. */
export function helpSwapOf(actor) {
  for ( const item of actor?.items ?? [] ) {
    const rule = contentOf(item).entry?.helpSwap;
    if ( rule ) return { item, rule };
  }
  return null;
}

const incapacitated = actor => INCAPACITATING.some(s => actor.statuses?.has(s));

/** Is this creature unable to act (Incapacitated and the conditions that include it)? */
export const cannotAct = token => incapacitated(token.actor);

/** The allies of the bearer within the rule's distance who are able to take part, nearest first (tokens). */
export function swapAllies(helper, rule) {
  const reach = lengthIn(rule.within, rule.units, helper.parent.grid.units);
  const others = helper.parent.tokens.filter(t => (t !== helper) && t.actor);
  const facts = others.map(t => ({
    id: t.uuid, ally: areAllies(helper, t), distance: distanceBetween(helper, t).value,
    incapacitated: incapacitated(t.actor), defeated: (t.actor.system?.attributes?.hp?.value ?? 1) <= 0
  }));
  return swapCandidates(facts, reach).map(id => others.find(t => t.uuid === id));
}
