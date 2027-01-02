/**
 * AOE-V10 (AOE-185): an area that starts from its caster (Cone, Line, Cube of range Self) stays on the caster's level. When the token
 * it was aimed at stands on another level, the user is told. That token is the one read at the aimed point (`aimAt`,
 * adapter/movement/space.mjs), never the one Foundry highlights: during a placement the core highlights nothing (ui/stale-hover.mjs).
 */

import { isSpaceAvailable } from "../../adapter/movement/space.mjs";
import { committedPosition } from "../../adapter/turn/turn.mjs";
import { log, loc } from "../shared.mjs";

/**
 * @param {Activity} activity
 * @param {TokenDocument|null} caster
 * @param {TokenDocument|null} aimed  The token at the aimed point.
 * @returns {boolean}  Whether the user was told.
 */
export function warnOtherLevel(activity, caster, aimed) {
  if ( !isSpaceAvailable() ) return false;
  const from = caster ? committedPosition(caster).level : null;
  if ( !aimed || !from || (aimed === caster) || ((committedPosition(aimed).level ?? from) === from) ) return false;
  const item = activity.item?.name ?? activity.name;
  ui.notifications.warn(loc("Zone.AutreNiveau", { item, name: aimed.name }));
  log(`area of ${item}: aimed at ${aimed.name} on another level, stays on the caster's`);
  return true;
}
