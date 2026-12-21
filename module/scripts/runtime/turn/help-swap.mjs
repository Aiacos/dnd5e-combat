/**
 * The swap of places a Help action allows (core/turn/help-swap.mjs), on the active GM: when the bearer takes the Help action (on an enemy: the mark is
 * laid, runtime/attack/help.mjs; or to help an ability check: the card of runtime/rolls/skill-aid.mjs), the bearer's player is offered the allies within
 * reach, and shown greyed the ones beyond it or Incapacitated (with the reason). A first answer "no", a closed window or no answer keeps everything where
 * it is: for this question nobody answers in the player's place, not even the GM.
 *
 * The pick is checked against the lists the GM computed itself. A greyed pick is a second question to the bearer's player with the reasons ("do it
 * anyway" / "give up"); forcing it is his, the GM writes the forced line itself after the swap. Then the ally's consent, through the ally window of
 * \`afterItem\` (runtime/items/ally-reaction-window.mjs, \`kind: "swap"\`): the ally's player, else the GM. When the same person answers for both creatures,
 * the pick is the consent; an Incapacitated ally cannot consent, so when it is forced the GM answers for it and says so. The exchange
 * (runtime/movement/exchange.mjs) happens only after a yes and after the GM computed the lists again: what was offered and exactly what was forced is
 * allowed, nothing more. It costs nothing more than the Help action. Anything else: nothing moves, nothing is spent, and a line says so.
 */

import { helpSwapOf, swapAllies, swapLists, cannotAct } from "../../adapter/turn/help-swap.mjs";
import { allyState } from "../../adapter/items/ally-reaction.mjs";
import { askChoice } from "../../adapter/engine/choices.mjs";
import { rollerFor } from "../../adapter/spells/concentration.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { swapPick, swapStillAllowed, swapAllyPlan, pickIsConsent } from "../../core/turn/help-swap.mjs";
import { ask, tellAll, tellGm, CLIENT_BUDGET_MS } from "../items/ally-reaction.mjs";
import { exchangePlaces } from "../movement/exchange.mjs";
import { reportForced } from "../engine/forced.mjs";
import { log, loc } from "../shared.mjs";

/** The reason a creature is greyed, as text. */
function reasonText(reason, ally, rule, scene) {
  const reach = Math.round(lengthIn(rule.within, rule.units, scene.grid.units) * 10) / 10;
  return loc(`Duo.Raison.${reason}`, { name: ally.name, distance: reach, units: scene.grid.units });
}

/** The bearer's window: "No" first (and kept first in a long list), then who may be offered, then the greyed ones with their reasons. */
function bearerOptions(found, rule, scene) {
  return [
    { id: "none", label: loc("Duo.Non"), preselect: true },
    ...found.offered.map(t => ({ id: t.uuid, label: t.name })),
    ...found.greyed.map(g => ({ id: g.token.uuid, label: g.token.name, class: "dnd5e-combat-choice-greyed",
      caption: g.reasons.map(r => reasonText(r, g.token, rule, scene)).join(" · ") }))
  ];
}

/** The second question, for a greyed pick: the reasons, "give up" first. True when the bearer's player insists. */
async function insists(helper, item, ally, reasons) {
  const answer = await askChoice(helper.actor, {
    actor: helper.actor.uuid, item: item.name, noGm: true,
    prompt: loc("Duo.Forcer", { name: ally.name, reasons: reasons.join(" · ") }),
    options: [{ id: "giveup", label: loc("Duo.Renoncer"), preselect: true }, { id: "force", label: loc("Duo.Quandmeme") }]
  });
  return answer?.id === "force";
}

/** The ally's consent: the pick itself, the GM for an Incapacitated ally that was forced, else the ally's window. True when it is given. */
async function consents(helper, ally, item, plan, state) {
  if ( plan.gmForIncapacitated ) {
    log(`${item.name}: ${ally.name} cannot consent (Incapacitated), the GM answers for it`);
    await tellGm(item, "Duo.GmPourNeutralise", { name: ally.name, item: item.name });
    return true;
  }
  if ( pickIsConsent(rollerFor(helper.actor), state.userId) ) {
    log(`${item.name}: the same person answers for ${helper.name} and ${ally.name}, the pick is the consent`);
    return true;
  }
  const consent = await ask(item, ally, { ...plan, userId: state.userId }, { token: ally.uuid, name: item.name, bard: helper.name, kind: "swap", budgetMs: CLIENT_BUDGET_MS });
  if ( !consent ) { await tellGm(item, "Duo.SansReponse", { name: ally.name, item: item.name }); return false; }
  if ( consent.answer !== "yes" ) { log(`${item.name}: ${ally.name} refuses the swap`); return false; }
  return true;
}

/** @param {TokenDocument} helper  The creature that just took the Help action. */
export async function offerHelpSwap(helper) {
  const found = helpSwapOf(helper.actor);
  if ( !found ) return;
  const { item, rule } = found;
  const scene = helper.parent;
  if ( cannotAct(helper) ) { log(`${item.name}: ${helper.name} cannot act, no swap offered`); return; }
  const around = swapAllies(helper, rule);
  if ( !around.offered.length && !around.greyed.length ) { log(`${item.name}: no ally within reach of ${helper.name}, no swap offered`); return; }
  const answer = await askChoice(helper.actor, {
    actor: helper.actor.uuid, item: item.name, prompt: loc("Duo.Choix", { item: item.name }), noGm: true,
    options: bearerOptions(around, rule, scene)
  });
  const pick = swapPick(swapLists(around), answer?.id);
  if ( pick.skip ) { log(`${item.name}: ${helper.name} keeps its place (${pick.skip})`); return; }
  const ally = [...around.offered, ...around.greyed.map(g => g.token)].find(t => t.uuid === pick.swap);
  const forced = pick.forced ?? [];
  if ( forced.length && !(await insists(helper, item, ally, forced.map(r => reasonText(r, ally, rule, scene)))) ) {
    log(`${item.name}: ${helper.name} gives up the swap with ${ally.name} (${forced.join(", ")})`);
    return;
  }
  const state = allyState(ally);
  const plan = swapAllyPlan({ incapacitated: cannotAct(ally), controller: state.controller }, { forced: forced.length > 0 });
  if ( plan.skip ) {
    log(`${item.name}: nothing asked of ${ally.name} (${plan.skip})`);
    if ( plan.skip === "absent" ) await tellGm(item, "Duo.Absent", { name: ally.name, item: item.name });
    return;
  }
  if ( !(await consents(helper, ally, item, plan, state)) ) return;
  // Both creatures may have moved, or been struck, while the ally was thinking: read again, and allow what was offered or forced, nothing more.
  if ( cannotAct(helper) || !swapStillAllowed(swapLists(swapAllies(helper, rule)), ally.uuid, forced) ) {
    log(`${item.name}: ${ally.name} or ${helper.name} is no longer able to swap, nothing done`);
    await tellGm(item, "Duo.Change", { name: ally.name, item: item.name });
    return;
  }
  try {
    if ( !(await exchangePlaces(helper, ally, "Retour.Echange")) ) throw new Error("a move was cancelled");
    log(`${item.name}: ${helper.name} and ${ally.name} swap places${forced.length ? ` (forced: ${forced.join(", ")})` : ""}`);
    await tellAll(item, "Duo.Carte", { name: helper.name, ally: ally.name });
    // The GM is the only author of the forced line, with the reasons it computed.
    if ( forced.length ) await reportForced({ actor: helper.actor, item, reasons: forced.map(r => reasonText(r, ally, rule, scene)), token: helper });
  } catch(err) {
    log(`${item.name}: the swap of ${helper.name} and ${ally.name} failed (${err.message})`);
    await tellGm(item, "Duo.Echec", { name: ally.name, item: item.name });
  }
}
