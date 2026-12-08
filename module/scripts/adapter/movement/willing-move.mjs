/**
 * §594: the willing part of a token's movement, measured along the path it travelled (core/movement/willing-move.mjs says what counts).
 *
 * The `moveToken` hook gives the segment just travelled (`movement.passed.waypoints`, from `movement.origin`); the core may cut one
 * movement into several pieces (checkpoints of an engine walk, regions): each piece is measured once, as it arrives. The distance is
 * measured by the token itself (`TokenDocument#measureMovementPath`, 3D, grid unit; client/documents/token.mjs:1088), from the
 * movement's origin — never from `token._source`, which is already the destination.
 */

import { MODULE_ID } from "../../constants.mjs";
import { willingDistance } from "../../core/movement/willing-move.mjs";

/** Is this movement action set down rather than travelled (`displace`, `blink`: Foundry's `teleport` actions)? */
function teleportAction(action) {
  return CONFIG.Token.movement?.actions?.[action]?.teleport === true;
}

/**
 * The willing distance of this piece of movement, in the scene's grid unit.
 * @param {TokenDocument} token
 * @param {object} movement      the `moveToken` movement data
 * @param {object} [operation]   the update operation (engine flags under `dnd5e-combat`)
 * @returns {{value: number, units: string}}
 */
export function willingMoveOf(token, movement, operation={}) {
  const units = token.parent?.grid?.units ?? "ft";
  const passed = movement?.passed?.waypoints ?? [];
  if ( !passed.length || !movement.origin ) return { value: 0, units };
  // A climb onto a ledge and a change of altitude while flying are `displace` steps the creature makes itself (runtime/movement/climb.mjs,
  // runtime/movement/altitude.mjs flag them `altitude`); every other teleport action is set down by someone else, or is a teleport.
  const selfPropelled = operation?.[MODULE_ID]?.altitude === true;
  let measured;
  try { measured = token.measureMovementPath([movement.origin, ...passed]); }
  catch(err) { console.warn(`${MODULE_ID} | ${token.name}: movement not measured`, err); return { value: 0, units }; }
  const segments = passed.map((w, i) => ({ distance: measured.segments?.[i]?.distance ?? 0, teleport: teleportAction(w.action), selfPropelled }));
  return { value: willingDistance(segments), units };
}

/** What the effect has recorded so far (`flags.dnd5e-combat.willingMove`), or null. */
export const recordedWillingMove = effect => effect?.getFlag?.(MODULE_ID, "willingMove") ?? null;
