/**
 * What the turn changes to the cost of a strike (the one rule that reads the budget's marks before `checkUse` and `spendUse`): the Monk's
 * Flurry of Blows and Martial Arts (§24, §27), the ordered strike of Commander's Strike (§90) and the weapon attack a spell leaves
 * allowed for the Bonus Action (`afterCast.strike`, Song of Victory). Read by the legality check and by the spending, so both see
 * the same cost.
 */

import { grantedStrikeRequest, serveGrantedStrike } from "../../core/turn/granted-strike.mjs";
import { currentTurnKey } from "../../adapter/turn/turn.mjs";
import { contentOf, identifierOf } from "../../adapter/content/content.mjs";

/** An unarmed strike (the Unarmed Strike item, or an attack classed "unarmed"). */
const isUnarmedStrike = activity => (activity?.type === "attack")
  && ((identifierOf(activity.item).id === "unarmed-strike") || (activity.attack?.type?.classification === "unarmed"));

/**
 * §24 : ce que le Moine change au coût d'une frappe à mains nues. Déluge de coups ouvert : gratuite (`flurry`). Arts martiaux :
 * payée de l'action Bonus quand l'action (et les attaques qu'elle couvre) est épuisée.
 * Song of Victory (`afterCast.strike`): a weapon attack (not an unarmed strike) once the Action is spent, the budget carrying the mark of
 * this turn, is paid by the Bonus Action (core/turn/granted-strike.mjs).
 */
export function monkRequest(activity, request, budget) {
  if ( !request || !budget ) return request;
  // §90 : Frappe commandée — l'attaque d'arme (ou à mains nues) ordonnée ce tour se paie par la Réaction, hors de l'action Attaquer.
  const strike = (activity?.type === "attack") && ["weapon", "unarmed"].includes(activity.attack?.type?.classification);
  if ( strike && budget.commanded && (budget.commanded.turn === currentTurnKey()) ) return { ...request, cost: "reaction", weaponAttack: false, commanded: true };
  // §27 : Prêtre de guerre — l'attaque ouverte vaut aussi pour une arme.
  const weapon = (activity?.type === "attack") && (activity.item?.type === "weapon");
  if ( ((budget.flurry ?? 0) > 0) && (isUnarmedStrike(activity) || (budget.flurryAny && weapon)) ) return { ...request, cost: "free", flurry: true };
  if ( weapon && !isUnarmedStrike(activity) && budget.grantedStrike ) {
    return grantedStrikeRequest(request, budget, { weapon: true, turnKey: currentTurnKey() });
  }
  if ( !isUnarmedStrike(activity) ) return request;
  const martial = activity.actor?.items.some(i => contentOf(i).entry?.martialArts === true);
  const actionLeft = (budget.action >= 1) || (budget.attacks.used < budget.attacks.granted);
  if ( martial && (request.cost === "action") && !actionLeft && (budget.bonus >= 1) ) return { ...request, cost: "bonus", weaponAttack: false };
  return request;
}

/** The budget once a use is spent: the order of Commander's Strike (§90) and the permission of Song of Victory are served by the strike that took them. */
export function servedMarks(budget, request) {
  const after = serveGrantedStrike(budget, request);
  return request?.commanded ? { ...after, commanded: null } : after;
}
