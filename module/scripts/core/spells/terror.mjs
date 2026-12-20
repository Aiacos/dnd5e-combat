/**
 * Heroes of Faerun F8 C, Boon of Terror (Flee, Fools!): `fleeNow: true` on the item whose reaction forces a saving throw; on a failure the
 * creature spends the turn it has just started moving away from the user. Pure: no dependency on Foundry.
 */
import { addDash } from "../turn/turn.mjs";

/** Error messages for the key. */
export function validateFleeNow(entry, at="") {
  return (!("fleeNow" in entry) || (entry.fleeNow === true)) ? [] : [`${at}fleeNow: true or absent`];
}

/**
 * The budget of the creature that flees on its own turn: one more Dash (its Speed added to the turn's movement) and the rest of the turn
 * spent (Action and Bonus Action). Its Reaction is its own.
 * @param {object} budget
 */
export function fledTurnBudget(budget) {
  return { ...addDash(budget), action: 0, bonus: 0 };
}
