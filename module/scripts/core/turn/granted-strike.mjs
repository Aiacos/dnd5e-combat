/**
 * A weapon attack the Bonus Action may pay (content key `afterCast.strike`, core/spells/after-cast.mjs; Song of Victory). Casting the spell
 * leaves a mark in the caster's turn budget (`grantedStrike: { turn, item }`); the first weapon attack of that turn made once the Action is
 * spent (and the attacks it gave) costs the Bonus Action instead of being refused; the attack that used it clears the mark.
 *
 * Pure: the shape is that of the Martial Arts rule (runtime/turn/strike-cost.mjs).
 */

/** The mark a cast leaves in the budget of the turn `turnKey`. */
export function grantedStrikeMark(turnKey, item) {
  return { turn: turnKey, item };
}

/**
 * The request of a weapon attack, paid by the Bonus Action when the budget carries this turn's mark, the Action (and the attacks it gave)
 * is spent and a Bonus Action is left. Otherwise the request is returned as it came: the usual refusal (forceable) stands.
 * @param {object} request  A use request (core/turn/turn.mjs `UseRequest`).
 * @param {object} budget   The turn budget.
 * @param {{weapon: boolean, turnKey: string|null}} context  `weapon`: the use is an attack made with a weapon (not an unarmed strike, not a spell attack).
 */
export function grantedStrikeRequest(request, budget, { weapon, turnKey }) {
  const mark = budget?.grantedStrike;
  if ( !request || !weapon || !mark || !turnKey || (mark.turn !== turnKey) || (request.cost !== "action") ) return request;
  const actionLeft = (budget.action >= 1) || (budget.attacks.used < budget.attacks.granted);
  if ( actionLeft || !(budget.bonus >= 1) ) return request;
  return { ...request, cost: "bonus", weaponAttack: false, grantedStrike: true };
}

/** The budget once the attack that used the mark is spent: the permission is for one attack only. */
export function serveGrantedStrike(budget, request) {
  return request?.grantedStrike ? { ...budget, grantedStrike: null } : budget;
}
