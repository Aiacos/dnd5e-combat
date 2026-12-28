/**
 * Heroes of Faerun F3: the window of a creature dropping to 0 Hit Points for the creatures that need not see it — only the declaration's
 * own conditions (a distance, a camp) limit it. Beside `seesDrop` (runtime/engine/reactions.mjs), which asks for sight.
 */

import { isObjectToken } from "../../adapter/movement/bodies.mjs";
import { isUnpilotedObject } from "../../adapter/table/unpiloted-object.mjs";
import { samePlane } from "../../adapter/vision/plane.mjs";
import { fireTargetWindow } from "./reactions.mjs";

/** `dropsNear`: every other creature of the scene, on the plane of the one that dropped (it is the source), sight or not. */
export function windowDropsNear(droppedToken) {
  if ( !droppedToken?.parent || isUnpilotedObject(droppedToken) ) return;   // REA-117
  const reactors = droppedToken.parent.tokens.filter(t => (t !== droppedToken) && t.actor && !isObjectToken(t) && samePlane(t, droppedToken)).map(t => t.uuid);
  if ( reactors.length ) fireTargetWindow("dropsNear", reactors, droppedToken.uuid, droppedToken.name, { promptKey: "ReactionTombe", what: "a creature dropping nearby" });
}
