/**
 * TRN-161 (owner, 2026-12-27): a token the engine holds for an object (`isObjectToken`: object flag, « Trap » creature type, group or
 * encounter actor) never becomes a combatant, unless the creation says so explicitly with the option
 * `options["dnd5e-combat"].objectCombatant === true`.
 */

import { MODULE_ID } from "../../constants.mjs";
import { isObjectToken } from "../movement/bodies.mjs";

/**
 * Creation option `options["dnd5e-combat"].objectCombatant: true`: lets an object (trap, group) into the tracker, refused otherwise.
 * `combat.createEmbeddedDocuments("Combatant", data, api.combat.allowObject())`. Other options given are kept.
 * @param {object} [options]
 * @returns {object}
 */
export function allowObject(options={}) {
  return { ...options, [MODULE_ID]: { ...(options[MODULE_ID] ?? {}), objectCombatant: true } };
}

/**
 * Is this combatant refused? Judged on its token, or on its actor when it has no token (`Actor#rollInitiative` with nothing on the
 * scene). An initiative event has neither: never refused.
 * @param {Combatant} combatant
 * @param {object} [options]  The options of its creation.
 */
export function refusesCombatant(combatant, options) {
  if ( options?.[MODULE_ID]?.objectCombatant === true ) return false;
  return isObjectToken(combatant.token ?? { actor: combatant.actor });
}
