/**
 * TRN-161 (owner, 2026-12-27): a token the engine holds for an object (`isObjectToken`: object flag, « Trap » creature type, group or
 * encounter actor) never becomes a combatant, unless the creation says so explicitly with the option
 * `options["dnd5e-combat"].objectCombatant === true`. Exception (owner, same day): an object the engine pilots (Spiritual Weapon), which sits
 * after its caster (§16.15). `neverCombatant` is the one rule every entrance asks; elsewhere a piloted object is still not a creature.
 */

import { MODULE_ID } from "../../constants.mjs";
import { isObjectToken } from "../movement/bodies.mjs";
import { pilotOf } from "../summons/pilot.mjs";

/**
 * Must this token stay out of combats? By its actor (trap, group, encounter): always. By the object flag alone: unless it is piloted, i.e.
 * summoned by an item whose content declares a `summon.pilot` rule (`pilotOf`, what makes the engine put the flag on a summon).
 * @param {TokenDocument|{actor: Actor|null}} token
 */
export function neverCombatant(token) {
  if ( isObjectToken({ actor: token?.actor }) ) return true;
  return isObjectToken(token) && !pilotOf(token);
}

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
  return neverCombatant(combatant.token ?? { actor: combatant.actor });
}
