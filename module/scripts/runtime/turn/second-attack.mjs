/**
 * #464 — the attack a click or a menu entry of a weapon makes at this point of the turn: its first attack, or, once the Attack action is
 * used up with this same weapon, the one it has for the Bonus Action (rule: core/turn/turn.mjs, `secondAttack`). Read only: what is refused, and
 * what it costs, stays with the legality check of the use itself (runtime/turn/turn.mjs).
 */
import { secondAttack, isDoubleClick } from "../../core/turn/turn.mjs";
import { combatantFor, readBudget, isOwnTurn, costFor } from "../../adapter/turn/turn.mjs";
import { useIssues } from "./turn.mjs";

const isMelee = activity => activity.attack?.type?.value !== "ranged";

/** Does this activity use up something of its own (a charge, a limited use)? */
const spends = activity => (activity.consumption?.targets?.length > 0) || !!activity.uses?.max;

/** @param {Activity} main  The weapon's first attack. @returns {Activity}  The attack to make now. */
export function attackForTurn(main) {
  const others = (main?.item?.system?.activities?.filter(a => (a.type === "attack") && (a !== main)) ?? []);
  if ( !others.length || (costFor(main) !== "action") ) return main;
  const combatant = combatantFor(main.actor);
  if ( !combatant || !isOwnTurn(combatant) || !(readBudget(combatant).struckWith ?? []).includes(main.item.id) ) return main;
  const bonus = others.filter(a => costFor(a) === "bonus");
  if ( !bonus.length ) return main;
  const at = secondAttack({ struck: true, melee: isMelee(main), issues: useIssues(main).budgetKeys,
    others: bonus.map(a => ({ cost: "bonus", melee: isMelee(a), spends: spends(a), issues: useIssues(a).budgetKeys })) });
  return bonus[at] ?? main;
}

/** This client's last click that engaged a target. */
let lastClick = null;

/**
 * The attack a click makes: `activity`, except at the end of a double click, which must not add the Bonus Action attack to the first one
 * — then the weapon's first attack, which the use lock (#418) or the legality window stops, as for any weapon.
 * @param {Activity} activity
 * @param {{ token: TokenDocument, target: TokenDocument, at: number }} click  `at`: the event's own `timeStamp`, this browser's clock.
 * @returns {Activity}
 */
export function attackOfClick(activity, { token, target, at }) {
  const click = { key: [token?.uuid, target?.uuid, activity?.item?.uuid].join(), at };
  const double = isDoubleClick(lastClick, click);
  lastClick = click;
  if ( !double || (activity.type !== "attack") ) return activity;
  const main = activity.item.system.activities.find(a => a.type === "attack");
  return (attackForTurn(main) === activity) ? main : activity;
}
