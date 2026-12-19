/**
 * The swap of places a Help action allows (core/turn/help-swap.mjs), on the active GM: when the bearer takes the Help action on an enemy and the
 * GM laid the mark (runtime/attack/help.mjs), the bearer's player is offered the allies within reach (a first answer "no" keeps everything where it
 * is); the pick is checked against the list the GM computed itself, then the ally's consent is asked through the ally window of `afterItem`
 * (runtime/items/ally-reaction-window.mjs, `kind: "swap"`): the ally's player, else the GM. The exchange (runtime/movement/exchange.mjs) happens only
 * after a "yes" and after the GM read both creatures again; it costs nothing more than the Help action. A refusal, a player who is not there, no answer,
 * an Incapacitated ally or bearer, a creature that moved away meanwhile: nothing moves, nothing is spent, and a line says so.
 */

import { helpSwapOf, swapAllies, cannotAct } from "../../adapter/turn/help-swap.mjs";
import { allyState } from "../../adapter/items/ally-reaction.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { swapPick, swapAllyPlan } from "../../core/turn/help-swap.mjs";
import { ask, tellAll, tellGm } from "../items/ally-reaction.mjs";
import { exchangePlaces } from "../movement/exchange.mjs";
import { log, loc } from "../shared.mjs";

/** @param {TokenDocument} helper  The creature that just took the Help action on an enemy. */
export async function offerHelpSwap(helper) {
  const found = helpSwapOf(helper.actor);
  if ( !found ) return;
  const { item, rule } = found;
  if ( cannotAct(helper) ) { log(`${item.name}: ${helper.name} cannot act, no swap offered`); return; }
  const allies = swapAllies(helper, rule);
  if ( !allies.length ) { log(`${item.name}: no ally within reach of ${helper.name}, no swap offered`); return; }
  const answer = await askChoice(helper.actor, {
    actor: helper.actor.uuid, item: item.name, prompt: loc("Duo.Choix", { item: item.name }),
    // "No" first: without an answer in time, askChoice keeps the first option.
    options: [{ id: "none", label: loc("Duo.Non") }, ...allies.map(t => ({ id: t.uuid, label: t.name }))]
  });
  const pick = swapPick(allies.map(t => t.uuid), answer?.id);
  if ( pick.skip ) { log(`${item.name}: ${helper.name} keeps its place (${pick.skip})`); return; }
  const ally = allies.find(t => t.uuid === pick.swap);
  const state = allyState(ally);
  const plan = swapAllyPlan({ incapacitated: cannotAct(ally), controller: state.controller });
  if ( plan.skip ) {
    log(`${item.name}: nothing asked of ${ally.name} (${plan.skip})`);
    if ( plan.skip === "absent" ) await tellGm(item, "Duo.Absent", { name: ally.name, item: item.name });
    return;
  }
  const consent = await ask(item, ally, { ...plan, userId: state.userId }, { token: ally.uuid, name: item.name, bard: helper.name, kind: "swap" });
  if ( !consent ) { await tellGm(item, "Duo.SansReponse", { name: ally.name, item: item.name }); return; }
  if ( consent.answer !== "yes" ) { log(`${item.name}: ${ally.name} refuses the swap`); return; }
  // Both creatures may have moved, or been struck, while the ally was thinking: read again before anything moves.
  if ( cannotAct(helper) || !swapAllies(helper, rule).some(t => t === ally) ) {
    log(`${item.name}: ${ally.name} or ${helper.name} is no longer able to swap, nothing done`);
    await tellGm(item, "Duo.Change", { name: ally.name, item: item.name });
    return;
  }
  try {
    await exchangePlaces(helper, ally, "Retour.Echange");
    log(`${item.name}: ${helper.name} and ${ally.name} swap places`);
    await tellAll(item, "Duo.Carte", { name: helper.name, ally: ally.name });
  } catch(err) {
    log(`${item.name}: the swap of ${helper.name} and ${ally.name} failed (${err.message})`);
    await tellGm(item, "Duo.Echec", { name: ally.name, item: item.name });
  }
}
