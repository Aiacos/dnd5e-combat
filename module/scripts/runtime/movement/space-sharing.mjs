/**
 * §105: sharing the cell of another creature. dnd5e decides who blocks a movement in
 * `TokenLayer5e#isOccupiedGridSpaceBlocking` (canvas/layers/tokens.mjs:10-49: only allies, creatures two sizes
 * apart and Tiny ones can be crossed) and then publishes `dnd5e.determineOccupiedGridSpaceBlocking(gridSpace, token,
 * options, found)`, whose set `found` can be modified (tokens.mjs:36-47): we remove from it the occupant whose cell can be
 * shared. The constrained path of dnd5e (canvas/token.mjs:113-118) and the engine's A* (adapter/movement/movement.mjs, `blocked`)
 * read this same function; the end of movement ("never on an occupied cell") reads `sharesSpaceWith` itself.
 */

import { sharesSpaceWith } from "../../adapter/movement/space-sharing.mjs";
import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { isDefeated } from "../../adapter/movement/movement.mjs";
import { route } from "../router.mjs";

function onBlocking(gridSpace, token, options, found) {
  if ( !found?.size || !token?.document ) return;
  for ( const other of Array.from(found) ) {
    if ( sharesSpaceWith(token.document, other.document) ) found.delete(other);
  }
}

export function registerSpaceSharing() {
  route("dnd5e.determineOccupiedGridSpaceBlocking", onBlocking, { label: "space sharing: passage refused" });
}

/**
 * §255: an object (placed trap, spiritual weapon: `flags.dnd5e-combat.object`) is not a creature — it does not block passage
 * and does not make its cell difficult, whatever the automation level. dnd5e judged it a creature of another side: a
 * spotted trap, visible again, closed the corridor (core drag and engine path).
 */
function dropObjects(gridSpace, token, options, found) {
  if ( !found?.size ) return;
  for ( const other of Array.from(found) ) if ( isObjectToken(other.document) ) found.delete(other);
}

/**
 * MOV-55: a dead creature's square is not Difficult Terrain. dnd5e lets a move through it (`CONFIG.DND5E.neverBlockStatuses`) but still
 * counts it as difficult for a creature of another disposition. Dying is not dead: only the status marked DEFEATED counts.
 */
function dropDead(gridSpace, token, options, found) {
  if ( !found?.size ) return;
  for ( const other of Array.from(found) ) if ( isDefeated(other) ) found.delete(other);
}

export function registerObjectPassage() {
  route("dnd5e.determineOccupiedGridSpaceBlocking", dropObjects, { label: "objects: never block" });
  route("dnd5e.determineOccupiedGridSpaceDifficult", dropObjects, { label: "objects: no difficult terrain" });
  route("dnd5e.determineOccupiedGridSpaceDifficult", dropDead, { label: "the dead: no difficult terrain" });
}
