/**
 * « An object the engine does not pilot »: a token that is no creature — a trap, a group or encounter actor, a token with the engine's
 * object flag — and that no caster commands. One predicate for them all: such an object never enters a combat (TRN-161,
 * adapter/turn/object-combatants.mjs), lies under everything else in the dynamic stack (STK-90, ui/stack-objects.mjs), has no creature's
 * menu (MNU-03) and causes no reaction (REA-117).
 * An object the engine pilots (Spiritual Weapon) is not one of them (the owner, 2026-12-27).
 */

import { isObjectToken } from "../movement/bodies.mjs";
import { pilotOf } from "../summons/pilot.mjs";

/**
 * By its actor (trap, group, encounter): always. By the object flag alone: unless it is piloted, i.e. summoned by an item whose content
 * declares a `summon.pilot` rule (`pilotOf`, what makes the engine put the flag on a summon).
 * @param {TokenDocument|{actor: Actor|null}} token
 */
export function isUnpilotedObject(token) {
  if ( isObjectToken({ actor: token?.actor }) ) return true;
  return isObjectToken(token) && !pilotOf(token);
}
