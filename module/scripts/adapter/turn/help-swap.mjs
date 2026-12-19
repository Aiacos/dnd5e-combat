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

/**
 * The allies around the bearer, read by the GM: the ones he may be offered (tokens, nearest first) and the greyed ones, each with its reasons
 * (`far`, `incapacitated`; core/turn/help-swap.mjs).
 * @returns {{offered: TokenDocument[], greyed: Array<{token: TokenDocument, reasons: string[]}>}}
 */
export function swapAllies(helper, rule) {
  const reach = lengthIn(rule.within, rule.units, helper.parent.grid.units);
  const others = helper.parent.tokens.filter(t => (t !== helper) && t.actor);
  const facts = others.map(t => ({
    id: t.uuid, ally: areAllies(helper, t), distance: distanceBetween(helper, t).value,
    incapacitated: incapacitated(t.actor), defeated: (t.actor.system?.attributes?.hp?.value ?? 1) <= 0
  }));
  const found = swapCandidates(facts, reach);
  const tokenOf = id => others.find(t => t.uuid === id);
  return { offered: found.offered.map(tokenOf), greyed: found.greyed.map(g => ({ token: tokenOf(g.id), reasons: g.reasons })) };
}

/** The same lists as ids, for the pure decisions. */
export const swapLists = found => ({ offered: found.offered.map(t => t.uuid), greyed: found.greyed.map(g => ({ id: g.token.uuid, reasons: g.reasons })) });
