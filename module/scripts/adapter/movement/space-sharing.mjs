/**
 * §105: sharing another creature's cell, seen from Foundry. A sheet ability (content `sharesSpace`, by
 * identifier: Air Form, Swarm…) counts by its presence; a spell (Gaseous Form) only by the effect it placed — knowing
 * it is not enough.
 */

import { contentOf } from "../content/content.mjs";
import { originItemOf } from "../engine/facts.mjs";
import { mayShareSpace, widerShare } from "../../core/movement/space-sharing.mjs";
import { samePlane } from "../vision/plane.mjs";

/** @returns {"enter"|"mutual"|null} */
export function shareKindOf(actor) {
  if ( !actor ) return null;
  let kind = null;
  for ( const item of actor.items ?? [] ) {
    if ( item.type === "spell" ) continue;
    kind = widerShare(kind, contentOf(item).entry?.sharesSpace ?? null);
  }
  for ( const effect of actor.effects ?? [] ) {
    if ( effect.disabled || effect.isSuppressed ) continue;
    const item = originItemOf(effect);
    if ( item ) kind = widerShare(kind, contentOf(item).entry?.sharesSpace ?? null);
  }
  return kind;
}

/**
 * Can the moving token cross the other's cell and stop there? Token documents.
 * @param {TokenDocument} mover
 * @param {TokenDocument} occupant
 * @param {object} [options]
 * @param {"enter"|"mutual"|null} [options.moverKind]  `shareKindOf(mover.actor)` already read by the caller, which compares the
 *   same token to all those of a scene (adapter/movement/path-world.mjs): its items are not read again for each occupant.
 */
export function sharesSpaceWith(mover, occupant, { moverKind }={}) {
  if ( !mover?.actor || !occupant?.actor ) return false;
  if ( !samePlane(mover, occupant) ) return true;   // §225: from one plane to the other, they do not get in each other's way
  return mayShareSpace((moverKind !== undefined) ? moverKind : shareKindOf(mover.actor), shareKindOf(occupant.actor));
}
