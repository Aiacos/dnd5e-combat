/**
 * The GM's quick-conditions drawer (ui/quick-conditions.mjs): the gesture itself. A status is set or removed the way the engine
 * does everywhere (`setStatus`: `Actor#toggleStatusEffect`), so dnd5e and the engine react as to any condition.
 */
import { setStatus } from "../../adapter/effects/conditions.mjs";
import { togglePlan } from "../../core/effects/quick-conditions.mjs";

/**
 * GM: toggles the status `id` on the token's actor. `group`: the statuses exclusive of each other it belongs to (the cover
 * conditions) — the others are removed first. Returns the steps applied (`[{ id, active }]`), or null when nothing can be done.
 * @param {TokenDocument} token
 * @param {string} id
 * @param {{ group?: string[] }} [options]
 */
export async function toggleQuickCondition(token, id, { group=[] }={}) {
  const actor = token?.actor;
  if ( !game.user.isGM || !actor || !id ) return null;
  const plan = togglePlan(id, actor.statuses, group);
  for ( const step of plan ) await setStatus(actor, step.id, step.active);
  return plan;
}
