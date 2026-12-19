/**
 * Heroes of Faerun F7, brick 2: the maximum of the dice of a damage roll (« take the maximum of each die instead of rolling », Boon of
 * Exquisite Radiance and Boon of Poison Mastery). Pure rules; the question and the roll are in adapter/damage/maximize.mjs.
 *
 * A declaration is `{ on: "preDamageRoll", if: { "roll.dealsType": <type> }, ask: { uses }, do: [{ type: "maximize", dice, damageType? }] }`:
 *  - `dice: "roll"`: every die of the roll, once it deals the type the condition names (Exquisite Radiance, whole roll);
 *  - `dice: "type"` + `damageType`: only the dice of the parts of that type (Perfect Poisoner).
 * The roll is the damage roll as it will be made: the activity's own parts and everything added to it (a smite, a coating, an accepted
 * bonus part), each part a `{ type?, types? }` — the type a part deals is its chosen `type`, else the list it offers.
 */

import { DAMAGE_TYPES } from "../content/enums.mjs";

export const MAXIMIZE_DICE = Object.freeze(["roll", "type"]);

/** The messages of an invalid `maximize` step (none when it is valid). */
export function maximizeStepErrors(step, at) {
  const errors = [];
  if ( !MAXIMIZE_DICE.includes(step?.dice) ) errors.push(`${at}: "maximize" dice: ${MAXIMIZE_DICE.join(" | ")}`);
  if ( step?.dice === "type" ) {
    if ( !DAMAGE_TYPES.includes(step.damageType) ) errors.push(`${at}: "maximize" with dice "type" needs damageType (${DAMAGE_TYPES.join(", ")})`);
  }
  else if ( "damageType" in (step ?? {}) ) errors.push(`${at}: "maximize" with dice "roll" takes no damageType`);
  for ( const key of Object.keys(step ?? {}) ) if ( !["type", "dice", "damageType"].includes(key) ) errors.push(`${at}.${key}: unknown key of "maximize"`);
  return errors;
}

/** Whether a declaration's moments and steps fit a `maximize` step: alone, with `ask`, at `preDamageRoll` only. */
export function maximizePlacementErrors(declaration, at) {
  const d = declaration;
  const alone = Array.isArray(d.do) && d.do.every(x => x?.type === "maximize");
  const moment = [d.on].flat();
  return (("ask" in d) && (moment.length === 1) && (moment[0] === "preDamageRoll") && alone) ? []
    : [`${at}.do: "maximize" requires preDamageRoll as the only moment, "ask", and no other step`];
}

/** The types one part of a roll deals: the chosen one, else the list it offers. */
export function partTypes(part) {
  return part?.type ? [part.type] : [part?.types ?? []].flat().filter(Boolean);
}

/** The damage types a whole roll deals, in the order of its parts, each once. */
export function rollTypes(parts) {
  return [...new Set((parts ?? []).flatMap(partTypes))];
}

/** Does the roll deal one of these types (a type or a list of them)? */
export function rollDealsType(parts, wanted) {
  const types = rollTypes(parts);
  return [wanted].flat().some(t => types.includes(t));
}

/**
 * Which parts of the roll take their maximum for this step. `dice: "roll"`: all of them; `dice: "type"`: those whose type is the step's
 * (a part that only offers a list, with no type chosen, is not one of them).
 * @param {Array<{type?: string, types?: string[]}>} parts
 * @param {{dice: string, damageType?: string}} step
 * @returns {number[]}  The indices.
 */
export function partsToMaximize(parts, step) {
  const all = (parts ?? []).map((p, i) => i);
  if ( step?.dice === "roll" ) return all;
  return all.filter(i => parts[i]?.type === step?.damageType);
}
