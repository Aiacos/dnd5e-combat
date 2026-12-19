/**
 * Does the creature a helper distracts perceive him? (`helpReach.perceived`, core/turn/help-reach.mjs.) By the Core's sight and hearing; a sight
 * it cannot tell (no canvas) never refuses.
 */

import { canSee } from "./vision.mjs";
import { canHear } from "./hearing.mjs";
import { perceivesHelper, unperceivedBeyondTouch } from "../../core/turn/help-reach.mjs";

/** Does this creature (a TokenDocument) see or hear the helper (a TokenDocument)? */
export function perceives(creature, helper) {
  return perceivesHelper(canSee(creature, helper), canHear(creature, helper));
}

/**
 * Is the target out of the helper's widened reach because it neither sees nor hears him? Only when the range was widened by `helpReach`, only
 * beyond touch (the grid's one square).
 * @param {object} range     The range of the activity (`rangeOf`).
 * @param {TokenDocument} helper
 * @param {TokenDocument} target
 * @param {{value: number}} measured  The distance between them, in the grid's unit.
 */
export function unheardBeyondTouch(range, helper, target, measured) {
  if ( !range?.helpReach?.perceived ) return false;
  return unperceivedBeyondTouch(range.helpReach, measured.value > (canvas.grid.distance + 1e-6), perceives(target, helper));
}
