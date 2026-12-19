/**
 * Heroes of Faerun F7, brick 2: the maximum of the dice of a damage roll (« take the maximum of each die instead of rolling », Boon of
 * Exquisite Radiance and Boon of Poison Mastery). Pure rules; the question and the roll are in adapter/damage/maximize.mjs.
 *
 * A declaration is `{ on: "preDamageRoll", if: { "roll.dealsType": <type> }, ask: { uses }, do: [{ type: "maximize", dice, damageType? }] }`:
 *  - `dice: "roll"`: every die of the roll, once it deals the type the condition names (Exquisite Radiance, whole roll);
 *  - `dice: "type"` + `damageType`: only the dice that deal that type, die by die: a die's own flavour (`1d4[poison]`), else its part's type.
 * The roll is the damage roll as it will be made: the activity's own parts and everything added to it (a smite, a coating, an accepted
 * bonus part), each part a `{ type?, types?, flavors?, dice? }` — the type a part deals is its chosen `type`, else the list it offers, plus the flavours of its terms.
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

/**
 * The types one part of a roll deals: its chosen type, else the list it offers, plus the damage types its terms carry as a flavour
 * (`1d4[radiant]` inside a slashing part: `part.flavors`, already limited to damage types by the adapter).
 * @param {{type?: string, types?: string[], flavors?: string[]}} part
 */
export function partTypes(part) {
  const own = part?.type ? [part.type] : [part?.types ?? []].flat().filter(Boolean);
  return [...new Set([...own, ...(part?.flavors ?? [])])];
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
 * The dice that take their maximum for this step, one by one. A part lists its dice as `part.dice = [{ type, done }]`: `type` is what the
 * die deals (its own flavour, else the part's type), `done` says it was already put at its maximum (by an earlier offer of the same roll).
 * `dice: "roll"`: every die not done; `dice: "type"`: those not done that deal the step's type.
 * @param {Array<{dice?: Array<{type?: string|null, done?: boolean}>}>} parts
 * @param {{dice: string, damageType?: string}} step
 * @returns {Array<[number, number]>}  `[part index, die index]` pairs.
 */
export function diceToMaximize(parts, step) {
  const out = [];
  (parts ?? []).forEach((part, i) => (part?.dice ?? []).forEach((die, j) => {
    if ( die.done ) return;
    if ( (step?.dice === "roll") || (die.type === step?.damageType) ) out.push([i, j]);
  }));
  return out;
}
