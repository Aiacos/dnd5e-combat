/**
 * §728 (#395) — the Dodge action ends early: its benefits are lost while the creature has the Incapacitated condition or a Speed of 0
 * (rule `PHB-dodge`).
 * Pure rules. The benefits are lost for good (the user's reading, 2026-12-16): they do not come back when the condition ends before the
 * creature's next turn. The runtime (runtime/effects/dodge-loss.mjs) clears the turn budget's `dodging`; the attack rule
 * (core/effects/conditions.mjs) also stops reading the `dodging` status of a target that carries one of these conditions.
 */
import { speedIsZero } from "../movement/movement.mjs";

/** Conditions that carry Incapacitated (dnd5e adds it as a rider; listed in case the rider is not there yet). */
export const DODGE_INCAPACITATED = Object.freeze(["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"]);
/** Conditions whose Speed is 0 (dnd5e `conditionEffects.noMovement` sets every speed to 0, config.mjs). */
export const DODGE_NO_MOVEMENT = Object.freeze(["grappled", "restrained"]);

/**
 * Why a dodging creature loses the benefit, or null when it keeps it.
 * @param {{statuses?: Iterable<string>, speeds?: Record<string, number>|null}} state  Its statuses, and its speeds
 *        (`system.attributes.movement.speeds`); no speed data: the Speed is not known to be 0.
 * @returns {"incapacitated"|"speedZero"|null}
 */
export function dodgeLost({ statuses=[], speeds=null }={}) {
  const has = new Set(statuses);
  if ( DODGE_INCAPACITATED.some(s => has.has(s)) ) return "incapacitated";
  if ( DODGE_NO_MOVEMENT.some(s => has.has(s)) || speedIsZero(speeds) ) return "speedZero";
  return null;
}
