/**
 * §656: what dnd5e says about a would-be follower — reads for `core/movement/follow.mjs`.
 *  - `Actor5e#hasConditionEffect("noMovement")` (documents/actor/actor.mjs:612) reads `CONFIG.DND5E.conditionEffects.noMovement`
 *    (config.mjs:3800: grappled, paralyzed, petrified, restrained, unconscious; settings.mjs:859-865 add stunned and exhaustion-5 under
 *    the legacy rules), immunities included; the same set zeroes every prepared speed (data/actor/templates/attributes.mjs:533-537).
 *  - prepared speeds: `system.attributes.movement.speeds.<type>` (adapter/movement/altitude.mjs, `speedsOf`).
 */

import { followBlocker } from "../../core/movement/follow.mjs";
import { isDeadActor } from "../health/death.mjs";
import { speedsOf } from "./altitude.mjs";

/** The best prepared speed over dnd5e's movement types, or null when it cannot be read. */
function bestSpeed(actor) {
  const types = Object.keys(CONFIG.DND5E?.movementTypes ?? {});
  if ( !actor?.system?.attributes?.movement || !types.length ) return null;
  const speeds = speedsOf(actor);
  const values = types.map(t => Number(speeds?.[t])).filter(Number.isFinite);
  return values.length ? Math.max(...values) : null;
}

/** Why this token's creature cannot follow (`{ key, status? }`), or null. */
export function followBlockerOf(token) {
  const actor = token?.actor;
  if ( !actor ) return null;
  return followBlocker({
    dead: isDeadActor(actor),
    noMovement: !!actor.hasConditionEffect?.("noMovement"),
    statuses: Array.from(actor.statuses ?? []),
    speed: bestSpeed(actor)
  });
}

/** The localized name of a status (dnd5e's `CONFIG.statusEffects`), or its id. */
export function statusName(status) {
  const name = CONFIG.statusEffects?.find?.(s => s.id === status)?.name ?? CONFIG.DND5E?.conditionTypes?.[status]?.name ?? status;
  return game.i18n.localize(name);
}
