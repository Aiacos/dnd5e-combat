/**
 * Where a teleportation lands. It does not cross the space between: once its space is accepted (or forced), the creature arrives there,
 * whatever stands on the way. The core does not see it so: it holds a `blink` back at a wall or a floor (canvas/placeables/token.mjs,
 * `constrainMovementPath`), and the creature stayed in front of it, its use spent (#544 for a forced space, then the accepted ones).
 */

import { MODULE_ID } from "../../constants.mjs";

/** `ignoreWalls` lifts the walls and the floors. An accepted space is a free one: dnd5e still keeps the move from ending on another creature. */
const ACCEPTED_LANDING = Object.freeze({ ignoreWalls: true });

/** Forcing is going there anyway: an occupied space as well (dnd5e's own `constrainMovementPath`, lifted by `ignoreTokens`). */
const FORCED_LANDING = Object.freeze({ ignoreTokens: true, ignoreWalls: true });

/** What the core may still hold a planned teleportation back at: `constrainOptions` of `Token#planMovement`. */
export const plannedLanding = () => ({ ...ACCEPTED_LANDING });

/**
 * Teleports a token to a space already judged.
 * @param {TokenDocument} token
 * @param {{x: number, y: number, elevation?: number}} to
 * @param {{forced?: boolean}} [how]  `forced`: a refused space, taken anyway.
 * @returns {Promise<boolean>}  false when the creature did not leave (a move the core or a listener refused): nothing was done.
 */
export async function blinkTo(token, { x, y, elevation }, { forced=false }={}) {
  const from = { x: token._source.x, y: token._source.y };
  const done = await token.move([{ x, y, elevation: elevation ?? token._source.elevation ?? 0, action: "blink", snapped: true }],
    { constrainOptions: forced ? FORCED_LANDING : ACCEPTED_LANDING, [MODULE_ID]: { cleared: true } });
  if ( done !== false ) return true;
  // Stopped after its arrival (a region), or its own space chosen: it is done all the same.
  return (token._source.x !== from.x) || (token._source.y !== from.y) || ((x === from.x) && (y === from.y));
}

/**
 * Is this space off the scene? The core moves no token there (same test, same function): it cannot be forced either.
 * @param {TokenDocument} token
 * @param {{x: number, y: number, elevation?: number}} to
 */
export function offScene(token, to) {
  const rect = globalThis.canvas?.dimensions?.rect;
  if ( !rect || !token.getMovementOrigin ) return false;
  const at = token.getMovementOrigin({ x: to.x, y: to.y, elevation: to.elevation ?? token._source.elevation ?? 0 });
  return !rect.contains(at.x, at.y);
}

/**
 * `dnd5e.preTeleport`: dnd5e's own "teleport" activity plans its move without `constrainOptions` (documents/activity/teleport.mjs,
 * `planTeleport`): a token dragged past a wall stopped in front of it. The planning opens right after this hook, in the same task.
 */
export function onPreTeleport(_activity, { tokens=[] }={}) {
  queueMicrotask(() => {
    const planning = canvas.tokens?._movementPlanningContext;
    if ( planning && tokens.includes(planning.object) ) Object.assign(planning.constrainOptions, ACCEPTED_LANDING);
  });
}
